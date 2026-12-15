import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/**
 * Recalcula nota média e total da loja num único UPDATE (sem janela entre ler e gravar:
 * duas avaliações ao mesmo tempo não deixam a média desatualizada).
 */
export async function recalcStoreRating(client: Prisma.TransactionClient | typeof db, storeId: string) {
  await client.$executeRaw`
    UPDATE "Store" s SET
      "ratingAvg" = COALESCE((SELECT ROUND(AVG(r."rating")::numeric, 1) FROM "Review" r WHERE r."storeId" = ${storeId}), 0),
      "ratingCount" = (SELECT COUNT(*) FROM "Review" r WHERE r."storeId" = ${storeId})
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
