import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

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
