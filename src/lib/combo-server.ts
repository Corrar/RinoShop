import "server-only";
import { db } from "./db";
import { comboEligible, parseComboItems, saleRowSelect, saleView, type SaleRow } from "./combo";
import { unitPrice } from "./cart";
import { storeKindOf } from "./verticals";

/** Produtos da loja que podem entrar num combo (para o formulário do produto) */
export async function listComboChoices(storeId: string, exceptId?: string) {
  const rows = await db.product.findMany({
    where: { storeId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { ...saleRowSelect, section: true },
  });
  return rows.filter(comboEligible).map((p) => ({ id: p.id, name: p.name, price: unitPrice(p), section: p.section }));
}

/** O que uma lista pública precisa trazer de cada produto para `brokenCombos` */
export type ComboRow = { id: string; comboItems: unknown; store: { offersServices: boolean; category: { slug: string } } };

/**
 * Combos que não dá para comprar agora (um item esgotou, saiu do cardápio…). O `available` do
 * combo não muda quando um item acaba: a conta é a mesma da página da loja e do pedido (saleView).
 * Uma consulta só, e nenhuma quando a lista não tem combo.
 */
export async function brokenCombos(rows: readonly ComboRow[]): Promise<Set<string>> {
  const combos = new Map<string, ComboRow>();
  const ids = new Set<string>();
  for (const r of rows) {
    // em serviço a lista de itens não vale (igual ao saleView)
    if (combos.has(r.id) || storeKindOf({ categorySlug: r.store.category.slug, offersServices: r.store.offersServices }) === "service") continue;
    const items = parseComboItems(r.comboItems);
    if (!items.length) continue;
    combos.set(r.id, r);
    ids.add(r.id);
    for (const i of items) ids.add(i.productId);
  }
  if (!combos.size) return new Set();
  const found = await db.product.findMany({ where: { id: { in: [...ids] } }, select: { ...saleRowSelect, storeId: true } });
  // o item só vale na própria loja, como no pedido
  const byStore = new Map<string, Map<string, SaleRow>>();
  const storeOf = new Map<string, string>();
  for (const p of found) {
    storeOf.set(p.id, p.storeId);
    if (!byStore.has(p.storeId)) byStore.set(p.storeId, new Map());
    byStore.get(p.storeId)!.set(p.id, p);
  }
  const broken = new Set<string>();
  for (const [id, r] of combos) {
    const menu = byStore.get(storeOf.get(id) ?? "");
    const combo = menu?.get(id);
    const view = menu && combo ? saleView(combo, menu, storeKindOf({ categorySlug: r.store.category.slug, offersServices: r.store.offersServices })) : null;
    if (!view || !view.available || view.stock === 0) broken.add(id);
  }
  return broken;
}
