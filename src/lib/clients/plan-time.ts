import "server-only";
import { Prisma } from "@prisma/client";
import { lineMinutes } from "@/lib/booking";
import { db } from "@/lib/db";
import { orderedMonths } from "@/lib/monthly";
import { readOrderItems, type OrderItem } from "@/lib/orders";
import { REAL_PLAN } from "./plan-mark";

/** Quanto dura cada consulta do pacote. Nada é gravado: sai do pedido ou do serviço de onde ele veio */

const NAME_MAX = 60;
export const cleanName = (v: string) => v.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, NAME_MAX).trim() || "Acompanhamento";

type Timed = { id: string; clientId: string; orderId: string | null; name: string };

/** O tempo do item por mês. Sozinho no pedido, vale o que o pedido ocupou; junto de outro serviço, só o dele */
function soldMinutes(o: { items: Prisma.JsonValue; slotMinutes: number | null }, name: string): number | null {
  const items = readOrderItems(o.items);
  const monthly = items.filter((i) => orderedMonths(i) !== null);
  const own: OrderItem | undefined = monthly.find((i) => cleanName(i.name) === name) ?? monthly[0];
  return (items.length === 1 && o.slotMinutes) || (own && lineMinutes(own)) || null;
}

/**
 * Minutos de cada um, por id: o do pedido de onde ele nasceu; renovado ou feito à mão, o do último pedido da pessoa com o
 * mesmo nome; senão, o do serviço por mês da loja com esse nome ou, tendo todos o mesmo tempo, o deles. null = ninguém disse.
 */
export async function planMinutes(storeId: string, plans: readonly Timed[]): Promise<Map<string, number | null>> {
  if (!plans.length) return new Map();
  const before = await db.clientPlan.findMany({
    where: { AND: [{ storeId, clientId: { in: [...new Set(plans.map((p) => p.clientId))] } }, REAL_PLAN, { orderId: { not: null } }] },
    orderBy: { createdAt: "desc" },
    select: { clientId: true, orderId: true, name: true },
  });
  const [orders, products] = await Promise.all([
    before.length ? db.order.findMany({ where: { storeId, id: { in: before.map((p) => p.orderId!) } }, select: { id: true, items: true, slotMinutes: true } }) : [],
    db.product.findMany({ where: { storeId, monthly: { not: Prisma.DbNull }, durationMin: { gt: 0 } }, orderBy: { available: "desc" }, select: { name: true, durationMin: true } }),
  ]);
  const inOrder = (orderId: string | null, name: string) => {
    const o = orders.find((x) => x.id === orderId);
    return o ? soldMinutes(o, name) : null;
  };
  const same = new Set(products.map((p) => p.durationMin)).size === 1 ? products[0].durationMin : null;
  return new Map(
    plans.map((p) => [
      p.id,
      inOrder(p.orderId, p.name) ??
        inOrder(before.find((b) => b.clientId === p.clientId && b.name === p.name)?.orderId ?? null, p.name) ??
        products.find((x) => cleanName(x.name) === p.name)?.durationMin ??
        same,
    ]),
  );
}
