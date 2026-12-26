import "server-only";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";

/**
 * Lojas que o cliente vê hoje, pela categoria principal: são as que saem do app se ela for ocultada
 * (a segunda categoria oculta não tira a loja do ar; ver visibleStoreWhere).
 */
export async function visibleStoresByCategory() {
  const rows = await db.store.groupBy({ by: ["categoryId"], where: { AND: [await visibleStoreWhere(), { isTest: false }] }, _count: true });
  return new Map(rows.map((r) => [r.categoryId, r._count]));
}
