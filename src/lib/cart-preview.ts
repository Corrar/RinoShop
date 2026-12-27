import "server-only";
import { acceptingNow } from "./order-pause";
import { db } from "@/lib/db";
import { getStoreLimits, visibleStoreWhere } from "@/lib/billing";
import { priceEstimate, type Estimate } from "@/lib/price-type";
import { parseComboItems, saleRowSelect, saleView, type SaleRow } from "@/lib/combo";
import { resolveLines, subtotalOf, type CartProduct, type StoredLine } from "@/lib/cart";
import { isDiscreetStore } from "@/lib/cart-reminder-rules";
import type { MeasureUnit } from "@/lib/measure";
import { productEmoji } from "@/lib/visuals";
import { storeKindOf } from "@/lib/verticals";
import { storeZone, type StoreZone } from "@/lib/store-zone";

/** Linha da sacola como o aparelho manda: só o necessário para preço e foto. */
export type PreviewLine = { productId: string; qty: number; options: string[]; /** por kg ou medida: quanto, em milésimos (sem ele vale o mínimo) */ amount?: number; unit?: MeasureUnit };

export type CartPreview = {
  store: {
    name: string;
    slug: string;
    logoUrl: string | null;
    brandColor: string;
    /** horário cru: o aparelho calcula "aberto/fechado" na hora em que mostra (não envelhece) */
    openingHours: string | null;
    /** fuso da cidade da loja */
    tz: StoreZone;
    acceptingOrders: boolean;
  };
  /** farmácia/saúde: sem nomes nem fotos dos itens, a tela do início é vista por outros */
  discreet: boolean;
  /** um por produto (escolhas diferentes somam), na ordem da sacola; vazio quando discreet */
  items: { productId: string; name: string; qty: number; imageUrl: string | null; emoji: string }[];
  /** itens que ainda valem na sacola */
  count: number;
  /** centavos, com o preço atual do cardápio (promoção e adicionais inclusos) */
  subtotal: number;
  estimate: Estimate;
};

/**
 * A prévia do cartão "Sacola esperando": a mesma conta que a sacola faz, a partir do cardápio
 * que a página pública mostra. Loja fora do ar para o público: null, e o cartão some.
 */
export async function getCartPreview(storeId: string, lines: PreviewLine[]): Promise<CartPreview | null> {
  const store = await db.store.findFirst({
    where: { AND: [await visibleStoreWhere(), { id: storeId }] },
    select: {
      name: true,
      slug: true,
      logoUrl: true,
      brandColor: true,
      openingHours: true,
      state: true,
      acceptingOrders: true,
      pausedUntil: true,
      serviceKind: true,
      offersServices: true,
      category: { select: { slug: true, icon: true } },
      extraCategory: { select: { slug: true } },
    },
  });
  if (!store) return null;
  const ids = [...new Set(lines.map((l) => l.productId))];
  // plano rebaixado: só o que o cardápio público mostra (a mesma ordem e o mesmo corte)
  const limits = await getStoreLimits(storeId);
  const shown =
    limits.maxProducts != null
      ? new Set(
          (
            await db.product.findMany({
              where: { storeId },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
              take: limits.maxProducts,
              select: { id: true },
            })
          ).map((p) => p.id),
        )
      : null;
  const wanted = shown ? ids.filter((id) => shown.has(id)) : ids;
  const rows = wanted.length
    ? await db.product.findMany({
        where: { id: { in: wanted }, storeId },
        select: { ...saleRowSelect, imageUrl: true, section: true, tags: true },
      })
    : [];
  const saleRows = new Map<string, SaleRow>(rows.map((p) => [p.id, p]));
  const partIds = [...new Set(rows.flatMap((p) => parseComboItems(p.comboItems).map((i) => i.productId)))].filter((id) => !saleRows.has(id));
  if (partIds.length) for (const p of await db.product.findMany({ where: { storeId, id: { in: partIds } }, select: saleRowSelect })) saleRows.set(p.id, p);
  // o tipo da loja decide as perguntas de sabor, que no combo viram opções
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const views = new Map(rows.map((p) => [p.id, saleView(p, saleRows, kind)]));
  const catalog = new Map<string, CartProduct>(
    rows.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        price: p.price,
        promoPrice: p.promoPrice,
        available: views.get(p.id)!.available,
        options: views.get(p.id)!.options,
        priceType: p.priceType,
        measure: views.get(p.id)!.measure,
        requiresPrescription: p.requiresPrescription,
      },
    ]),
  );
  const stored: StoredLine[] = lines.map((l, i) => ({ key: String(i), productId: l.productId, qty: l.qty, note: "", options: l.options, ...(l.amount ? { amount: l.amount, ...(l.unit ? { unit: l.unit } : {}) } : {}) }));
  const resolved = resolveLines(stored, catalog);
  const discreet = isDiscreetStore({ categorySlug: store.category.slug, extraCategorySlug: store.extraCategory?.slug ?? null, serviceKind: store.serviceKind });

  // o mesmo produto com escolhas diferentes vira uma entrada só (senão "Pizza e Pizza")
  const byProduct = new Map<string, CartPreview["items"][number]>();
  if (!discreet) {
    const row = new Map(rows.map((p) => [p.id, p]));
    for (const l of resolved) {
      const seen = byProduct.get(l.productId);
      if (seen) seen.qty += l.qty;
      else {
        const p = row.get(l.productId)!;
        byProduct.set(l.productId, { productId: l.productId, name: l.name, qty: l.qty, imageUrl: p.imageUrl, emoji: productEmoji(p, store.category) });
      }
    }
  }
  return {
    store: {
      name: store.name,
      slug: store.slug,
      logoUrl: store.logoUrl,
      brandColor: store.brandColor,
      openingHours: store.openingHours,
      tz: storeZone(store.state),
      acceptingOrders: acceptingNow(store),
    },
    discreet,
    items: [...byProduct.values()],
    count: resolved.reduce((s, l) => s + l.qty, 0),
    subtotal: subtotalOf(resolved),
    estimate: priceEstimate(resolved.map((l) => l.priceType)),
  };
}
