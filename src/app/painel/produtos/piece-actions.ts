"use server";

import { Prisma } from "@prisma/client";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { isTooBusy } from "@/lib/lock-retry";
import { noteChange } from "@/lib/piece-moves";
import { refreshProductPages } from "@/lib/product-availability";
import { inOtherCombo } from "@/lib/product-guards";
import { lockStore } from "@/lib/product-import-save";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { canUseVariants, countsStock, hasVariants, sameVariant, withAxes, type Variant, type VariantKey } from "@/lib/variants";
import { loadVariants, lockPieces, sellAtCounter, setVariants, undoCounterSale } from "@/lib/variants-server";

/* A lista "Peças" da loja de roupa: vender no balcão, desfazer e repor */

/** `key` null = tamanho único */
export async function sellPiece(productId: string, key: VariantKey | null) {
  const { store } = await requireMerchant();
  return sellAtCounter({ id: store.id, slug: store.slug }, productId, key);
}

export async function undoPiece(productId: string, key: VariantKey | null, sale: string) {
  const { store } = await requireMerchant();
  return undoCounterSale({ id: store.id, slug: store.slug }, productId, key, sale);
}

/** `before`: o que a folha mostrava ao abrir. O que a pessoa não mudou segue o banco: um pedido pode ter baixado */
export type Restock = { variants: Variant[]; before: Variant[] } | { stock: number; before: number | null };
export type Restocked = { ok: true; stock: number; variants: Variant[] } | { ok: false; message: string };

const MAX_CELLS = 1_000;
const no = (message: string): Restocked => ({ ok: false, message });
const list = (v: unknown): Variant[] | null => (Array.isArray(v) && v.length <= MAX_CELLS ? v.filter((x) => x && typeof x === "object" && typeof x.s === "string" && typeof x.c === "string") : null);

export async function restockPiece(productId: string, sent: Restock): Promise<Restocked> {
  const { store } = await requireMerchant();
  const grid = sent && "variants" in sent ? list(sent.variants) : null;
  const single = sent && "stock" in sent && Number.isInteger(sent.stock) && sent.stock >= 0 && sent.stock <= 99_999 ? sent.stock : null;
  if (typeof productId !== "string" || (!grid?.length && single === null)) return no("Não deu para ler a quantidade. Atualize a página.");
  let back = false;
  let result: Restocked;
  try {
    result = await db.$transaction(async (tx) => {
      await lockStore(tx, store.id);
      await lockPieces(tx, [productId], store.id);
      const piece = await tx.product.findFirst({ where: { id: productId, storeId: store.id } });
      if (!piece) return no("Peça não encontrada. Atualize a página.");
      const now = (await loadVariants([productId], tx)).get(productId) ?? [];
      const was = { stock: piece.stock, available: piece.available, variants: now };
      const wasOut = (piece.stock ?? 1) <= 0;
      if (grid?.length) {
        const options = withAxes(piece.options);
        if (!canUseVariants(store, { ...piece, options })) return no("Esta peça não conta quantidade por tamanho. Abra a peça para mudar.");
        if (!now.length && (await inOtherCombo(store.id, productId, tx))) return no("Esta peça está num combo. Tire ela do combo para contar por tamanho.");
        // tamanho criado em outro aparelho não veio daqui: gravar zeraria
        if (now.some((v) => !grid.some((x) => sameVariant(x, v)))) return no("Esta peça mudou em outro aparelho. Feche e abra de novo.");
        // contando, quem diz se o tamanho acabou é a quantidade
        if (!now.length) await tx.product.update({ where: { id: productId }, data: { options: options.map((g) => (g.axis ? { ...g, choices: g.choices.map((c) => ({ ...c, off: undefined })) } : g)) } });
        const total = await setVariants(tx, productId, grid, { before: list("before" in sent ? sent.before : null) });
        if (total === null) return no("Os tamanhos desta peça mudaram. Atualize a página.");
        back = wasOut && total > 0;
        return { ok: true, stock: total, variants: [...(await noteChange(tx, store.id, productId, was)).variants] };
      }
      if (hasVariants(now)) return no("Esta peça agora conta por tamanho. Atualize a página.");
      if (!countsStock(store, piece)) return no("Esta peça não conta quantidade. Abra a peça para mudar.");
      const stock = sent.before === single && piece.stock !== null ? piece.stock : single!;
      const available = stock <= 0 ? false : wasOut || piece.available;
      await tx.product.update({ where: { id: productId }, data: { stock, available } });
      await noteChange(tx, store.id, productId, was);
      back = wasOut && stock > 0;
      return { ok: true, stock, variants: [] };
    }, { ...STORE_TX, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (e) {
    if (isTooBusy(e)) return no(STORE_BUSY);
    throw e;
  }
  if (result.ok) {
    refreshProductPages(store.slug);
    if (back) alertBackInStockLater([productId]);
  }
  return result;
}
