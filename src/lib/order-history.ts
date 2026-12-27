import "server-only";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { coversOrder } from "@/lib/ratings";
import { activeStaff } from "@/lib/store-team";

/** Histórico de quem tem conta: o resumo, quais pedidos pedem nota e o que a pessoa economizou (Perfil). */

type Row = { id: string; storeId: string; channel: string; status: string; total: number; createdAt: Date; completedAt: Date | null; store: { status: string } };
type Rated = { storeId: string; orderId: string | null; visitKey: string | null; createdAt: Date };

/** "Seu resumo": os três números saem dos mesmos pedidos, os que não foram cancelados */
export function ordersSummary(orders: readonly Pick<Row, "storeId" | "status" | "total">[]): { count: number; spent: number; shops: number } {
  const done = orders.filter((o) => o.status !== "CANCELLED");
  return { count: done.length, spent: done.reduce((s, o) => s + o.total, 0), shops: new Set(done.map((o) => o.storeId)).size };
}

/**
 * "Como foi?": no pedido concluído mais recente de cada loja (ativa), se ele ainda não tem nota.
 * Só quem comprou avalia, então pedido cancelado ou só pelo WhatsApp não pede nota.
 * `ownStores`: as lojas em que a pessoa não avalia (ownStoreIds).
 */
export function reviewsToAsk(orders: readonly Row[], reviews: readonly Rated[], ownStores: ReadonlySet<string>): Set<string> {
  const rated = new Set(reviews.map((r) => r.orderId));
  const ask = new Set<string>();
  const seen = new Set<string>();
  for (const o of orders) {
    if (seen.has(o.storeId) || o.channel !== "APP" || o.status !== "COMPLETED") continue;
    seen.add(o.storeId);
    const covered = reviews.some((r) => r.storeId === o.storeId && coversOrder(r, o));
    if (!rated.has(o.id) && !covered && o.store.status === "ACTIVE" && !ownStores.has(o.storeId)) ask.add(o.id);
  }
  return ask;
}

/** Destas lojas, as da pessoa e aquelas em que ela trabalha agora: nelas ela não avalia (a mesma regra do canAskReview) */
export async function ownStoreIds(userId: string, storeIds: string[]): Promise<Set<string>> {
  if (!storeIds.length) return new Set();
  const rows = await db.store.findMany({
    where: { id: { in: storeIds }, OR: [{ ownerId: userId }, { staff: { some: { userId, ...activeStaff() } } }] },
    select: { id: true },
  });
  return new Set(rows.map((s) => s.id));
}

/** Perfil, "o que a gente notou". O desconto soma cupom, entrega grátis e prêmio do cartão fidelidade: não dá para dizer que foi cupom */
export function savingsInsight(orders: readonly { discount: number }[]): { tag: string; title: string; caption: string } | null {
  const saved = orders.reduce((s, o) => s + o.discount, 0);
  if (saved <= 0) return null;
  const n = orders.filter((o) => o.discount > 0).length;
  return { tag: "Economia", title: `Você já economizou ${money(saved)}`, caption: `em ${n} ${n === 1 ? "pedido" : "pedidos"} com desconto` };
}
