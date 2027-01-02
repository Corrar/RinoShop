import "server-only";
import { db } from "@/lib/db";
import { orderNumber } from "@/lib/constants";
import { sendPushToDesk } from "@/lib/push";
import { workingStaff } from "@/lib/store-team";
import { TROUBLE_HOURS, troubleLine, troubleOf, type TroubleKey } from "./trouble-text";

/** Os pedidos que estão com a pessoa agora, em todas as lojas */
const inHand = (userId: string, now: Date) => ({ channel: "APP" as const, mode: "DELIVERY" as const, status: { in: ["ACCEPTED" as const, "READY" as const] }, courier: { userId, role: "COURIER" as const, ...workingStaff(now) } });

/** `told`: as lojas a avisar agora. Vazio = repetiu o mesmo aviso. null = não há pedido com a pessoa */
export async function setTrouble(userId: string, kind: TroubleKey, said: string, now = new Date()): Promise<string[] | null> {
  const note = kind === "OTHER" ? said : null;
  return db.$transaction(async (tx) => {
    // dois toques ao mesmo tempo: o segundo já vê o aviso do primeiro
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
    const orders = await tx.order.findMany({ where: inHand(userId, now), select: { id: true, storeId: true } });
    if (!orders.length) return null;
    const was = await tx.riderTrouble.findUnique({ where: { userId } });
    const same = was?.kind === kind && was.note === note && troubleOf(was, now) !== null;
    const row = { kind, note, at: now, orderIds: orders.map((o) => o.id) };
    await tx.riderTrouble.upsert({ where: { userId }, create: { userId, ...row }, update: row });
    // o quadro da loja só lê de novo quando updatedAt muda
    await tx.order.updateMany({ where: { id: { in: orders.map((o) => o.id) } }, data: { updatedAt: now } });
    // repetir o mesmo motivo só avisa a loja do pedido que chegou depois
    return [...new Set(orders.filter((o) => !same || !was.orderIds.includes(o.id)).map((o) => o.storeId))];
  });
}

export async function clearTrouble(userId: string, now = new Date()) {
  const { count } = await db.riderTrouble.deleteMany({ where: { userId } });
  if (count) await db.order.updateMany({ where: inHand(userId, now), data: { updatedAt: now } });
}

/** Nunca lança. Lê de novo antes de mandar: quem já resolveu não avisa */
export async function notifyTrouble(userId: string, storeIds: string[], now = new Date()) {
  try {
    const t = await db.riderTrouble.findUnique({ where: { userId } });
    const text = troubleOf(t, now);
    if (!text) return;
    for (const storeId of storeIds) {
      const orders = await db.order.findMany({ where: { ...inHand(userId, now), storeId, id: { in: t!.orderIds } }, orderBy: { number: "asc" }, select: { id: true, number: true, courier: { select: { name: true } } } });
      if (!orders.length) continue;
      await sendPushToDesk(storeId, {
        title: `${orders[0].courier?.name ?? "O entregador"} avisou de um problema`,
        body: `${troubleLine(orders[0].courier?.name ?? "O entregador", text)}. ${orders.length === 1 ? "Pedido" : "Pedidos"} ${orders.map((o) => orderNumber(o.number)).join(", ")}. Fale com a pessoa.`,
        url: `/painel/pedidos?pedido=${orders[0].id}`,
        tag: `rinoshop-problema-${userId}`,
      });
    }
  } catch (e) {
    console.error("push: problema no caminho", e);
  }
}

/** Faxina */
export const purgeTroubles = async (now: Date) => (await db.riderTrouble.deleteMany({ where: { at: { lt: new Date(now.getTime() - TROUBLE_HOURS * 3_600_000) } } })).count;
