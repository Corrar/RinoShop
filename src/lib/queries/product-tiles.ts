import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { listingStoreWhere } from "@/lib/city";
import { brokenCombos } from "@/lib/combo-server";
import { openState } from "@/lib/hours";
import { storeZone } from "@/lib/store-zone";
import type { CategoryLite } from "./category-lite";

/* Produtos em vitrine (Top 10, ofertas, busca): seleção, cartão e limites por loja */

export type DealData = {
  id: string;
  name: string;
  section: string;
  tags: string;
  imageUrl: string | null;
  price: number;
  promoPrice: number;
  /** FIXED | FROM ("a partir de") | QUOTE (sob orçamento) */
  priceType: string;
  offPct: number;
  store: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    open: boolean;
    openLabel: string;
    deliveryAvailable: boolean;
    deliveryFee: number | null;
    deliveryTimeMin: number | null;
    deliveryTimeMax: number | null;
    category: CategoryLite;
  };
};

export const tileSelect = {
  id: true,
  name: true,
  section: true,
  tags: true,
  imageUrl: true,
  price: true,
  promoPrice: true,
  priceType: true,
  // combo: some da vitrine quando falta um item (brokenCombos)
  comboItems: true,
  store: {
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      brandColor: true,
      openingHours: true,
      state: true,
      deliveryAvailable: true,
      deliveryFee: true,
      deliveryTimeMin: true,
      deliveryTimeMax: true,
      offersServices: true,
      category: { select: { slug: true, name: true, color: true, icon: true } },
    },
  },
} satisfies Prisma.ProductSelect;
export type TileRow = Prisma.ProductGetPayload<{ select: typeof tileSelect }>;

/** Produto para cartões (ofertas, Top 10): preço promocional só quando é menor que o cheio */
export type ProductTileData = Omit<DealData, "promoPrice"> & { promoPrice: number | null };

export function toTile(r: TileRow, now: Date): ProductTileData {
  const promo = r.promoPrice != null && r.promoPrice < r.price && r.price > 0 ? r.promoPrice : null;
  return {
    id: r.id,
    name: r.name,
    section: r.section,
    tags: r.tags,
    imageUrl: r.imageUrl,
    price: r.price,
    promoPrice: promo,
    priceType: r.priceType,
    offPct: promo != null ? Math.round((1 - promo / r.price) * 100) : 0,
    store: {
      id: r.store.id,
      slug: r.store.slug,
      name: r.store.name,
      logoUrl: r.store.logoUrl,
      brandColor: r.store.brandColor,
      ...(({ open, label }) => ({ open, openLabel: label }))(openState(r.store.openingHours, now, storeZone(r.store.state))),
      deliveryAvailable: r.store.deliveryAvailable,
      deliveryFee: r.store.deliveryFee,
      deliveryTimeMin: r.store.deliveryTimeMin,
      deliveryTimeMax: r.store.deliveryTimeMax,
      category: r.store.category,
    },
  };
}

/** Limita a N produtos por loja, mantendo a ordem */
export function capPerStore<T extends { store: { id: string } }>(list: T[], max: number, take: number): T[] {
  const perStore = new Map<string, number>();
  const out: T[] = [];
  for (const d of list) {
    const n = perStore.get(d.store.id) ?? 0;
    if (n >= max) continue;
    perStore.set(d.store.id, n + 1);
    out.push(d);
    if (out.length >= take) break;
  }
  return out;
}

/** Produtos com preço promocional (lojas abertas e maior desconto primeiro, no máx. 2 por loja) */
export async function getDailyDeals(take = 12): Promise<DealData[]> {
  const now = new Date();
  const visible = await listingStoreWhere();
  const rows = await db.product.findMany({
    // remédio de receita não entra em oferta, ranking ou banner (Anvisa)
    where: { available: true, requiresPrescription: false, promoPrice: { not: null }, store: visible },
    select: tileSelect,
    take: 200,
  });
  const broken = await brokenCombos(rows);
  const deals = rows
    .filter((r) => !broken.has(r.id))
    .map((r) => toTile(r, now))
    .filter((d): d is DealData => d.promoPrice != null)
    .sort((a, b) => Number(b.store.open) - Number(a.store.open) || b.offPct - a.offPct);
  return capPerStore(deals, 2, take);
}

export const TOP_DAYS = 30;

/**
 * "Top 10": produtos mais enviados em pedidos pelo WhatsApp nos últimos 30 dias.
 * Enquanto a cidade ainda tem poucos pedidos, completa com os destaques e as
 * promoções das lojas (no máx. 2 por loja). `ranked` diz quantos vieram de pedidos reais.
 */
export async function getTopProducts(
  take = 10,
  /** produtos já mostrados em outra vitrine: não entram no preenchimento (os pedidos reais ficam) */
  exclude: ReadonlySet<string> = new Set(),
): Promise<{ items: (ProductTileData & { orders: number })[]; ranked: number }> {
  const now = new Date();
  const since = new Date(now.getTime() - TOP_DAYS * 86_400_000);
  const visible = await listingStoreWhere();
  const groups = await db.storeEvent.groupBy({
    by: ["refId"],
    // só lojas desta vitrine: os pedidos de uma cidade maior (ou de loja de teste) não tomam as vagas
    where: { type: "PRODUCT_ORDER", createdAt: { gte: since }, refId: { not: null }, store: visible },
    _count: { _all: true },
    orderBy: { _count: { refId: "desc" } },
    // folga: esgotado, apagado e remédio de receita saem da lista só depois
    take: 200,
  });
  const orders = new Map(groups.map((g) => [g.refId as string, g._count._all]));
  const [orderedRows, fillRows] = await Promise.all([
    orders.size
      ? db.product.findMany({
          where: { id: { in: [...orders.keys()] }, available: true, requiresPrescription: false, store: visible },
          select: tileSelect,
        })
      : Promise.resolve([] as TileRow[]),
    db.product.findMany({
      where: { available: true, requiresPrescription: false, store: visible, OR: [{ featured: true }, { promoPrice: { not: null } }] },
      select: { ...tileSelect, featured: true },
      orderBy: [{ featured: "desc" }, { sortOrder: "asc" }],
      take: 120,
    }),
  ]);
  const broken = await brokenCombos([...orderedRows, ...fillRows]);
  const ranked = orderedRows
    .filter((r) => !broken.has(r.id))
    .map((r) => ({ ...toTile(r, now), orders: orders.get(r.id) ?? 0 }))
    .sort((a, b) => b.orders - a.orders || Number(b.store.open) - Number(a.store.open));
  const seen = new Set(ranked.map((r) => r.id));
  const fill = fillRows
    .filter((r) => !seen.has(r.id) && !broken.has(r.id) && !exclude.has(r.id))
    .map((r) => ({ tile: { ...toTile(r, now), orders: 0 }, featured: r.featured }))
    .sort(
      (a, b) =>
        Number(b.tile.store.open) - Number(a.tile.store.open) ||
        Number(b.featured) - Number(a.featured) ||
        b.tile.offPct - a.tile.offPct,
    )
    .map((x) => x.tile);
  const rankedTop = capPerStore(ranked, 3, take);
  const items = capPerStore([...rankedTop, ...fill], 3, take);
  return { items, ranked: rankedTop.length };
}

/** Foto/descrição/tags de produtos (os resultados da busca não trazem esses campos) */
export async function getProductExtras(ids: string[]) {
  if (!ids.length) return new Map<string, { imageUrl: string | null; description: string; tags: string }>();
  const rows = await db.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, imageUrl: true, description: true, tags: true },
  });
  return new Map(rows.map((r) => [r.id, { imageUrl: r.imageUrl, description: r.description, tags: r.tags }]));
}

/* --------------------------------- cupons ---------------------------------- */
