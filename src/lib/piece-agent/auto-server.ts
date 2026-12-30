import "server-only";
import { Prisma } from "@prisma/client";
import { STORE_TX } from "@/lib/addons-server";
import { db } from "@/lib/db";
import { retryLockConflict } from "@/lib/lock-retry";
import { lockStore } from "@/lib/product-import-save";
import { sendPushToUser } from "@/lib/push";
import { isFashion } from "@/lib/variants";
import { autoDue, autoPush, keep, parseAgent, pickAuto } from "./auto";
import { cutPrice } from "./cut";
import { loadFacts } from "./facts-server";
import { applyCuts } from "./moves-server";
import type { PieceAgent } from "./types";

/**
 * Muda Store.pieceAgent partindo do que está no banco agora, com a loja travada: a chave que o dono liga, o "Desfazer" e o
 * envio da manhã escrevem no mesmo campo, e nenhum apaga o do outro. `change` devolve null para deixar como está.
 */
export const updateAgent = (storeId: string, change: (now: PieceAgent) => PieceAgent | null): Promise<PieceAgent | null> =>
  retryLockConflict(() =>
    db.$transaction(
      async (tx) => {
        await lockStore(tx, storeId);
        const row = await tx.store.findUnique({ where: { id: storeId }, select: { pieceAgent: true } });
        const next = row && change(parseAgent(row.pieceAgent));
        if (next) await tx.store.update({ where: { id: storeId }, data: { pieceAgent: next } });
        return next;
      },
      { ...STORE_TX, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    ),
  );

/** aviso de rotina: vale até o fim do dia */
const DELIVERY = { ttl: 12 * 3600, urgency: "normal" as const };

export type AutoRun = { stores: number; pieces: number; failed: number; remaining: number };

/**
 * O automático de baixar o preço (cron da manhã): uma vez por semana em cada loja de roupa que ligou. A semana é marcada
 * antes de mexer, então uma segunda chamada não baixa de novo; se der erro antes de baixar, a marca volta e amanhã ele
 * tenta outra vez. `storeIds` restringe (testes); loja que não coube no tempo fica para amanhã.
 */
export async function runPieceAuto({ now = new Date(), storeIds, budgetMs = Number.POSITIVE_INFINITY }: { now?: Date; storeIds?: string[]; budgetMs?: number } = {}): Promise<AutoRun> {
  const started = Date.now();
  const result: AutoRun = { stores: 0, pieces: 0, failed: 0, remaining: 0 };
  const rows = await db.store.findMany({
    where: { ...(storeIds ? { id: { in: storeIds } } : {}), status: "ACTIVE", deletedAt: null, owner: { active: true }, pieceAgent: { path: ["auto", "on"], equals: true } },
    select: { id: true, slug: true, name: true, ownerId: true, offersServices: true, pieceAgent: true, category: { select: { slug: true } } },
    orderBy: { id: "asc" },
  });
  const due = rows.filter((s) => isFashion(s) && autoDue(parseAgent(s.pieceAgent), now));

  for (const [i, s] of due.entries()) {
    if (Date.now() - started >= budgetMs) {
      result.remaining = due.length - i;
      break;
    }
    try {
      const cut = await oneStore(s, now);
      if (cut === null) continue;
      result.stores++;
      result.pieces += cut;
      // sem aparelho com avisos, o cartão em Peças conta do mesmo jeito
      if (cut) await sendPushToUser(s.ownerId, autoPush(s, cut), DELIVERY).catch((e) => console.error("ajudante das peças: aviso", s.id, e));
    } catch (e) {
      result.failed++;
      console.error("ajudante das peças: automático", s.id, e);
    }
  }
  return result;
}

/** Quantas peças baixou; null = outra chamada já fez, ou o dono desligou agora */
async function oneStore(store: Parameters<typeof applyCuts>[0], now: Date): Promise<number | null> {
  const at = now.toISOString();
  const facts = await loadFacts(store, now);
  const price = new Map(facts.map((p) => [p.id, p.price]));
  let before: PieceAgent["last"] = null;
  // a lista já vai com a marca: se a função cair depois de baixar, o "Desfazer" ainda sabe o que ele fez.
  // `kept` leva todas: se o dono tirar o desconto na própria peça, ele não põe de novo daqui a um mês
  const agent = await updateAgent(store.id, (a) => {
    if (!autoDue(a, now)) return null;
    before = a.last;
    const ids = pickAuto(facts, a);
    return { ...a, last: { at, items: ids.map((id) => ({ id, promo: cutPrice(price.get(id)!, a.auto.pct) })) }, kept: keep(a.kept, ids) };
  });
  if (!agent) return null;
  const plan = agent.last!.items;
  if (!plan.length) return 0;
  /** `free` = as que ele escolheu e não baixou: continuam valendo para outra semana */
  const rewrite = (last: PieceAgent["last"], free: string[]) => updateAgent(store.id, (a) => (a.last?.at === at ? { ...a, last, kept: a.kept.filter((id) => !free.includes(id)) } : null));
  try {
    const items = (await applyCuts(store, plan.map((i) => i.id), agent.auto.pct)).items.map(({ id, promo }) => ({ id, promo }));
    // vendeu, mudou de preço ou entrou em promoção entre a escolha e a baixa: vale o que foi feito
    if (JSON.stringify(items) !== JSON.stringify(plan)) await rewrite({ at, items }, plan.flatMap((i) => (items.some((x) => x.id === i.id) ? [] : i.id)));
    return items.length;
  } catch (e) {
    await rewrite(before, plan.map((i) => i.id)).catch(() => {});
    throw e;
  }
}
