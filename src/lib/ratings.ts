import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { tokenMatches } from "./orders";

/**
 * Recalcula nota média e total da loja (sem as avaliações ocultas pela moderação).
 *
 * Primeiro trava a linha da loja (comando separado) e só depois faz a conta: em READ COMMITTED
 * cada comando enxerga o que já foi confirmado quando ele começa. Se a conta viesse no mesmo
 * UPDATE que espera a trava, ela usaria a foto de antes da espera e perderia a avaliação que
 * outra pessoa acabou de gravar (duas avaliações juntas = total 1 em vez de 2).
 * FOR NO KEY UPDATE (e não FOR UPDATE) porque quem grava uma avaliação já segura a trava fraca
 * da chave estrangeira na loja; FOR UPDATE esbarraria nela e travaria as duas.
 */
export async function recalcStoreRating(client: Prisma.TransactionClient | typeof db, storeId: string): Promise<void> {
  // fora de transação a trava não duraria até o UPDATE: abre uma
  if ("$transaction" in client) return client.$transaction((tx) => recalcStoreRating(tx, storeId));
  await client.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR NO KEY UPDATE`;
  await client.$executeRaw`
    UPDATE "Store" s SET
      "ratingAvg" = COALESCE((SELECT ROUND(AVG(r."rating")::numeric, 1) FROM "Review" r WHERE r."storeId" = ${storeId} AND r."hiddenAt" IS NULL), 0),
      "ratingCount" = (SELECT COUNT(*) FROM "Review" r WHERE r."storeId" = ${storeId} AND r."hiddenAt" IS NULL)
    WHERE s."id" = ${storeId}`;
}

/**
 * Só avalia quem comprou: um pedido pelo app nesta loja que chegou até o fim (COMPLETED).
 * Pedido cancelado, em andamento ou só um clique no WhatsApp não contam — assim a nota
 * da loja vem de clientes de verdade, não de concorrente ou de conta criada para inflar.
 */
export async function hasBoughtAt(userId: string, storeId: string, client: Prisma.TransactionClient | typeof db = db) {
  const order = await client.order.findFirst({
    where: { userId, storeId, channel: "APP", status: "COMPLETED" },
    select: { id: true },
  });
  return Boolean(order);
}

/**
 * "Como foi?" na tela do pedido: só pede avaliação se a loja está ativa, a pessoa não é a dona
 * e ainda não avaliou a loja. Sem login (`userId` null) pede: a pessoa entra ao tocar na estrela.
 */
export async function canAskReview(storeId: string, userId: string | null): Promise<boolean> {
  const store = await db.store.findUnique({ where: { id: storeId }, select: { status: true, deletedAt: true, ownerId: true } });
  if (!store || store.status !== "ACTIVE" || store.deletedAt || store.ownerId === userId) return false;
  if (!userId) return true;
  return !(await db.review.findUnique({ where: { storeId_userId: { storeId, userId } }, select: { id: true } }));
}

/**
 * Estrela tocada na tela do pedido: confere que o pedido terminou e é de quem está logado. Pedido
 * feito sem conta passa a ser da conta quando o código do acompanhamento confere (é a mesma prova
 * que abre a tela do pedido), e assim a avaliação fica liberada. Pedido de outra conta nunca muda.
 */
export async function reviewTarget(orderId: string, token: string | null, userId: string): Promise<{ ok: true; slug: string } | { ok: false }> {
  if (typeof orderId !== "string" || orderId.length > 40) return { ok: false };
  const o = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      tokenHash: true,
      status: true,
      channel: true,
      store: { select: { slug: true, status: true, deletedAt: true, ownerId: true } },
    },
  });
  if (!o || o.channel !== "APP" || o.status !== "COMPLETED") return { ok: false };
  if (o.store.status !== "ACTIVE" || o.store.deletedAt || o.store.ownerId === userId) return { ok: false };
  if (o.userId === userId) return { ok: true, slug: o.store.slug };
  if (o.userId !== null || !tokenMatches(o.tokenHash, token)) return { ok: false };
  // só liga se continuar sem dono (duas contas com o mesmo link: a primeira fica)
  const claimed = await db.order.updateMany({ where: { id: o.id, userId: null }, data: { userId } });
  return claimed.count ? { ok: true, slug: o.store.slug } : { ok: false };
}
