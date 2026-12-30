import "server-only";
import { db } from "./db";
import { isTooBusy, retryLockConflict } from "./lock-retry";
import { revalidatePath } from "./public-cache";
import { alertBackInStockLater } from "./stock-alert";
import { isFashion } from "./variants";

/** As telas que mostram estoque ou "Esgotado": painel, loja e equipe */
export function refreshProductPages(slug: string) {
  revalidatePath("/painel/produtos");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
  revalidatePath(`/equipe/${slug}/produtos`);
}

/** A peça de roupa volta à venda, e a data fica guardada: guardada fora da loja, ela não estava parada. A loja é travada antes da peça, como no "Vendi" */
const putBack = (storeId: string, productId: string) =>
  retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR KEY SHARE`;
      const { count } = await tx.product.updateMany({ where: { id: productId, available: false }, data: { available: true } });
      // dois toques juntos: voltou uma vez só
      if (count) await tx.pieceMove.create({ data: { storeId, productId, qty: 1, kind: "BACK" } });
    }, { timeout: 20_000, maxWait: 10_000 }),
  );

/**
 * "À venda" ↔ "Esgotado" de um produto da loja (dono pelo painel, atendente pela página da equipe).
 * `next` = estado desejado (vindo do botão); sem ele, inverte. Dois cliques rápidos não se anulam.
 */
export async function setProductAvailable(store: { id: string; slug: string }, productId: string, next?: boolean): Promise<{ ok: boolean; message?: string; code?: "NO_STOCK" }> {
  const product = typeof productId === "string" ? await db.product.findFirst({ where: { id: productId, storeId: store.id }, select: { id: true, available: true, stock: true, store: { select: { offersServices: true, category: { select: { slug: true } } } } } }) : null;
  if (!product) return { ok: false, message: "Produto não encontrado. Atualize a página." };
  const available = typeof next === "boolean" ? next : !product.available;
  if (available === product.available) return { ok: true };
  if (available && product.stock === 0)
    return { ok: false, code: "NO_STOCK", message: "O estoque está zerado. Abra o produto e informe a quantidade para voltar à venda." };
  try {
    if (available && isFashion(product.store)) await putBack(store.id, product.id);
    else await db.product.update({ where: { id: product.id }, data: { available } });
  } catch (e) {
    if (isTooBusy(e)) return { ok: false, message: "A loja está sendo atualizada. Tente de novo em instantes." };
    throw e;
  }
  refreshProductPages(store.slug);
  if (available) alertBackInStockLater([product.id]);
  return { ok: true };
}
