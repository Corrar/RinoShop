import "server-only";
import { db } from "@/lib/db";
import { renumber } from "@/lib/menu-order";

/** bem acima de qualquer cardápio real; só barra requisição abusiva */
export const MAX_ORDER_IDS = 5000;

/**
 * Grava a ordem do cardápio de uma loja: `ids` são os produtos na sequência escolhida na tela.
 * Só mexe em produtos da própria loja (id de outra loja é ignorado). Devolve quantos produtos
 * a loja tem depois de numerar.
 */
export async function saveMenuOrderFor(storeId: string, ids: string[]): Promise<number> {
  if (!Array.isArray(ids) || ids.length > MAX_ORDER_IDS || ids.some((id) => typeof id !== "string" || id.length > 64))
    throw new Error("Ordem inválida.");
  return db.$transaction(async (tx) => {
    // trava a loja: cadastro de produto e outra gravação de ordem ao mesmo tempo esperam a vez
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    const current = await tx.product.findMany({
      where: { storeId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, section: true, sortOrder: true },
    });
    const next = renumber(current, ids);
    if (next.length)
      await tx.$executeRaw`
        UPDATE "Product" AS p SET "sortOrder" = v.ord
        FROM unnest(${next.map((n) => n.id)}::text[], ${next.map((n) => n.sortOrder)}::int[]) AS v(id, ord)
        WHERE p."id" = v.id AND p."storeId" = ${storeId} AND p."sortOrder" <> v.ord`;
    return next.length;
  });
}
