"use server";

import { z } from "zod";
import { requiredMoney } from "@/components/painel/schemas";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";
import { STOCK_MAX, priceEdit, stockEdit } from "@/lib/catalog-list";
import { db } from "@/lib/db";
import { afterItemSaved } from "@/lib/item-check/server";
import { isTooBusy } from "@/lib/lock-retry";
import { refreshProductPages } from "@/lib/product-availability";
import { lockStore } from "@/lib/product-import-save";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { storeKindOf } from "@/lib/verticals";

/* Preço e quantidade mudados na própria lista de itens, com os limites do cadastro. `seen` é o que a tela mostrava: se
   mudou no meio do caminho (outro aparelho, um pedido), nada é gravado e a pessoa confere. O Desfazer usa a mesma ação */

export type QuickDone<Extra = object> = ({ ok: true; was: number; now: number } & Extra) | { ok: false; message: string };
const no = (message: string) => ({ ok: false as const, message });
const GONE = "Item não encontrado. Atualize a página.";

const id = z.string().min(1).max(64);
const priceSent = z.object({ id, typed: z.string().max(20), seen: z.number().int() });
/** a mesma conferência do campo de preço do cadastro */
const priceField = requiredMoney({ label: "o preço" });

/** `typed`: como a pessoa escreveu ("12,50") */
export async function changePrice(productId: string, typed: string, seen: number): Promise<QuickDone> {
  const { store } = await requireMerchant();
  const sent = priceSent.safeParse({ id: productId, typed, seen });
  if (!sent.success) return no("Não deu para ler o preço. Atualize a página.");
  const cents = priceField.safeParse(sent.data.typed);
  if (!cents.success) return no(cents.error.issues[0].message);
  const price = cents.data;
  let result: QuickDone;
  try {
    result = await db.$transaction(async (tx) => {
      // a loja travada é a mesma fila do cadastro: os dois não gravam por cima um do outro
      await lockStore(tx, store.id);
      const item = await tx.product.findFirst({ where: { id: sent.data.id, storeId: store.id } });
      if (!item) return no(GONE);
      const how = priceEdit(item);
      if (!how) return no("O preço deste item muda no cadastro dele. Toque no nome para abrir.");
      if (item.price !== sent.data.seen) return no("O preço deste item mudou em outro aparelho. Atualize a página e confira.");
      // "a partir de R$ 0,00" não diz nada ao cliente
      if (how === "FROM" && price <= 0) return no("Informe o valor mínimo.");
      if (price !== item.price) await tx.product.update({ where: { id: item.id }, data: { price } });
      return { ok: true, was: item.price, now: price };
    }, STORE_TX);
  } catch (e) {
    if (isTooBusy(e)) return no(STORE_BUSY);
    throw e;
  }
  if (result.ok && result.was !== result.now) {
    refreshProductPages(store.slug);
    await afterItemSaved(store, sent.data.id, false);
  }
  return result;
}

const stockSent = z.object({ id, stock: z.number().int().min(0).max(STOCK_MAX), seen: z.number().int(), on: z.boolean().optional() });

/** `on`: só no Desfazer de um zero, para o item pausado não voltar à venda. Sem ele, o que volta a ter unidade volta à venda */
export async function changeStock(productId: string, stock: number, seen: number, on?: boolean): Promise<QuickDone<{ /** estava à venda antes */ wasOn: boolean }>> {
  const { store } = await requireMerchant();
  const sent = stockSent.safeParse({ id: productId, stock, seen, on });
  if (!sent.success) return no(`Use um número inteiro, de 0 a ${STOCK_MAX.toLocaleString("pt-BR")}.`);
  const d = sent.data;
  const item = await db.product.findFirst({ where: { id: d.id, storeId: store.id } });
  if (!item) return no(GONE);
  if (!stockEdit(item, storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }))) return no("A quantidade deste item muda no cadastro dele. Toque no nome para abrir.");
  const available = d.stock <= 0 ? false : d.seen <= 0 ? (d.on ?? true) : item.available;
  // a conferência e a gravação são uma coisa só: o pedido que baixar agora faz esta não valer
  const { count } = await db.product.updateMany({ where: { id: d.id, storeId: store.id, stock: d.seen, available: item.available, variants: { none: {} } }, data: { stock: d.stock, available } });
  if (!count) return no("A quantidade mudou agora há pouco. Atualize a página e confira.");
  refreshProductPages(store.slug);
  // depois do Desfazer (8 s): quem espera não recebe aviso de um engano
  if (available && !item.available) alertBackInStockLater([d.id], 12_000);
  return { ok: true, was: d.seen, now: d.stock, wasOn: item.available };
}
