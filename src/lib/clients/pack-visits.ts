import "server-only";
import type { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import type { VisitWord } from "@/lib/monthly";
import { wasNoShow } from "@/lib/order-details";
import { parseSlot } from "@/lib/preferred-slot";
import { visitWordOf } from "@/lib/visit-word";
import { planKind } from "./plan-mark";

/**
 * O que quem comprou o pacote vê dele: o dia e a hora de cada consulta que a loja marcou por ele. Só entra a que nasceu
 * do acompanhamento DESTE pedido, na ficha a que ele ainda está ligado (planKind). Avulsa, pacote criado à mão e consulta
 * de ficha trocada não têm essa marca. Nada da ficha sai daqui: nem o nome do pacote nela, nem o código.
 *
 * Quem chama já conferiu que a pessoa pode ver o pedido.
 */
export type PackVisit = { id: string; /** "AAAA-MM-DD|HH:MM" */ slot: string; minutes: number; professionalName: string | null; done: boolean; /** a 2ª de 6; null = o pacote não diz quantas */ n: number | null };
export type Pack = { /** "consulta" e "consultas", na palavra do ramo */ word: VisitWord; of: number | null; /** qual delas é a do próprio pedido */ own: number | null; visits: PackVisit[] };
type PackOrder = { id: string; storeId: string; clientId: string | null; status: OrderStatus; cancelledBy: string | null; cancelReason: string | null; preferredSlot: string | null };

/** O que buscar do pedido */
export const packOrderSelect = { id: true, storeId: true, clientId: true, status: true, cancelledBy: true, cancelReason: true, preferredSlot: true } as const;

export async function packsOf(orders: readonly PackOrder[]): Promise<Map<string, Pack>> {
  const packs = new Map<string, Pack>();
  // a falta na primeira cancela o pedido, mas o pacote continua
  const open = new Map(orders.filter((o) => o.clientId && (o.status !== "CANCELLED" || wasNoShow(o))).map((o) => [o.id, o]));
  if (!open.size) return packs;
  const rows = await db.clientPlan.findMany({
    where: { orderId: { in: [...open.keys()] } },
    select: { id: true, orderId: true, storeId: true, clientId: true, visits: true, store: { select: { name: true, tagline: true, trade: true, categoryOther: true, offersServices: true, category: { select: { slug: true } } } } },
  });
  // o pedido saiu desta ficha e o acompanhamento ainda não: não é mais dele
  const plans = rows.filter((p) => open.get(p.orderId!)?.clientId === p.clientId && open.get(p.orderId!)?.storeId === p.storeId);
  if (!plans.length) return packs;
  const visits = await db.storeVisit.findMany({
    where: { status: { in: ["BOOKED", "DONE"] }, OR: plans.map((p) => ({ storeId: p.storeId, clientId: p.clientId, kind: planKind(p.id) })) },
    orderBy: [{ slot: "asc" }, { id: "asc" }],
    select: { id: true, kind: true, slot: true, minutes: true, professionalName: true, status: true },
  });
  for (const p of plans) {
    const o = open.get(p.orderId!)!;
    const its = visits.filter((v) => v.kind === planKind(p.id) && parseSlot(v.slot)?.time);
    const first = o.status !== "CANCELLED" && parseSlot(o.preferredSlot) ? o.preferredSlot! : null;
    const all = [...its, ...(first ? [{ id: o.id, slot: first }] : [])].sort((a, b) => a.slot.localeCompare(b.slot));
    // sem número combinado, ou a loja marcou além dele: aí "7 de 6" só confunde
    const nth = (id: string) => (p.visits !== null && all.length <= p.visits ? all.findIndex((v) => v.id === id) + 1 : null);
    packs.set(p.orderId!, {
      word: visitWordOf({ ...p.store, categorySlug: p.store.category.slug }),
      of: p.visits,
      own: first ? nth(o.id) : null,
      visits: its.map(({ id, slot, minutes, professionalName, status }) => ({ id, slot, minutes, professionalName, done: status === "DONE", n: nth(id) })),
    });
  }
  return packs;
}
