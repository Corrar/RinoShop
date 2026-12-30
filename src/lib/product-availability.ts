import "server-only";
import { db } from "./db";
import { revalidatePath } from "./public-cache";
import { alertBackInStockLater } from "./stock-alert";

/** As telas que mostram estoque ou "Esgotado": painel, loja e equipe */
export function refreshProductPages(slug: string) {
  revalidatePath("/painel/produtos");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
  revalidatePath(`/equipe/${slug}/produtos`);
}

/**
 * "À venda" ↔ "Esgotado" de um produto da loja (dono pelo painel, atendente pela página da equipe).
 * `next` = estado desejado (vindo do botão); sem ele, inverte. Dois cliques rápidos não se anulam.
 */
export async function setProductAvailable(store: { id: string; slug: string }, productId: string, next?: boolean): Promise<{ ok: boolean; message?: string; code?: "NO_STOCK" }> {
  const product = typeof productId === "string" ? await db.product.findFirst({ where: { id: productId, storeId: store.id }, select: { id: true, available: true, stock: true } }) : null;
  if (!product) return { ok: false, message: "Produto não encontrado. Atualize a página." };
  const available = typeof next === "boolean" ? next : !product.available;
  if (available === product.available) return { ok: true };
  if (available && product.stock === 0)
    return { ok: false, code: "NO_STOCK", message: "O estoque está zerado. Abra o produto e informe a quantidade para voltar à venda." };
  await db.product.update({ where: { id: product.id }, data: { available } });
  refreshProductPages(store.slug);
  if (available) alertBackInStockLater([product.id]);
  return { ok: true };
}
