"use server";

import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { refreshProductPages } from "@/lib/product-availability";
import { alertBackInStockLater } from "@/lib/stock-alert";

const MAX = 99_999;

/**
 * "Repor" do Início: quantas a loja tem agora. `seen` = o que a tela mostrava: se um pedido baixou no meio do caminho, nada
 * é gravado, e a pessoa confere de novo. Com quantidade por tamanho, repõe na ficha.
 */
export async function restockItem(productId: string, stock: number, seen: number): Promise<{ ok: boolean; message?: string }> {
  const { store } = await requireMerchant();
  if (typeof productId !== "string" || ![stock, seen].every(Number.isInteger) || stock < 1 || stock > MAX) return { ok: false, message: "Diga quantas você tem agora." };
  // o que voltou a ter unidade volta à venda; o que a loja tirou do ar com unidade continua fora
  const { count } = await db.product.updateMany({ where: { id: productId, storeId: store.id, stock: seen, variants: { none: {} } }, data: { stock, ...(seen <= 0 && { available: true }) } });
  if (!count && (await db.productVariant.count({ where: { product: { id: productId, storeId: store.id } } }))) return { ok: false, message: "Este item tem quantidade por tamanho. Abra a ficha dele para repor." };
  if (!count) return { ok: false, message: "A quantidade mudou agora há pouco. Atualize a página e confira." };
  refreshProductPages(store.slug);
  if (seen <= 0) alertBackInStockLater([productId]);
  return { ok: true };
}
