import "server-only";

import { listPrice, type PriceExtra } from "@/lib/list-price";
import { onSaleAt, parseSaleHours, saleWindowText } from "@/lib/sale-hours";
import { isFashion } from "@/lib/variants";
import { storeKindOf } from "@/lib/verticals";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { productsOutsidePlan } from "@/lib/billing";
import { listingStoreWhere } from "@/lib/city";
import { brokenCombos } from "@/lib/combo-server";
import { openNow, openState } from "@/lib/hours";
import { acceptingNow } from "@/lib/order-pause";
import { storeZone } from "@/lib/store-zone";
import { memo } from "@/lib/public-cache";
import type { ServedCity } from "@/lib/served-cities";
import type { CategoryLite } from "./category-lite";

/* Produtos em vitrine (Top 10, ofertas, busca): seleção, cartão e limites por loja */

export type DealData = PriceExtra & {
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
    /** a loja pausou os pedidos pelo app */
    paused: boolean;
    deliveryAvailable: boolean;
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
  // preço zero com o valor no tamanho: mostra o tamanho mais barato (listPrice)
  options: true,
  course: true,
  measure: true,
  build: true,
  // combo: some da vitrine quando falta um item (brokenCombos)
  comboItems: true,
  // roupa vendida some da vitrine (soldPiece)
  stock: true,
  store: {
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      brandColor: true,
      openingHours: true,
      acceptingOrders: true,
      pausedUntil: true,
      state: true,
      deliveryAvailable: true,
      deliveryTimeMin: true,
      deliveryTimeMax: true,
      offersServices: true,
      category: { select: { slug: true, name: true, color: true, icon: true } },
    },
  },
} satisfies Prisma.ProductSelect;
export type TileRow = Prisma.ProductGetPayload<{ select: typeof tileSelect }>;

/** Loja de roupa: peça sem unidade foi vendida e não volta. Nas outras, o item esgotado segue como sempre */
const soldPiece = (r: TileRow) => r.stock != null && r.stock <= 0 && isFashion(r.store);

/** Produto para cartões (ofertas, Top 10): preço promocional só quando é menor que o cheio */
export type ProductTileData = Omit<DealData, "promoPrice"> & { promoPrice: number | null };

export function toTile(r: TileRow, now: Date): ProductTileData {
  const shown = listPrice(r);
  const promo = shown.promoPrice != null && shown.promoPrice < shown.price && shown.price > 0 ? shown.promoPrice : null;
  return {
    id: r.id,
    name: r.name,
    section: r.section,
    tags: r.tags,
    imageUrl: r.imageUrl,
    price: shown.price,
    promoPrice: promo,
    priceType: shown.priceType,
    unit: shown.unit,
    max: shown.max,
    pack: shown.pack,
    offPct: promo != null ? Math.round((1 - promo / shown.price) * 100) : 0,
    store: {
      id: r.store.id,
      slug: r.store.slug,
      name: r.store.name,
      logoUrl: r.store.logoUrl,
      brandColor: r.store.brandColor,
      ...(({ open, label }) => ({ open, openLabel: label }))(openState(r.store.openingHours, now, storeZone(r.store.state))),
      paused: !acceptingNow(r.store, now),
      deliveryAvailable: r.store.deliveryAvailable,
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
  const [broken, outside] = await Promise.all([brokenCombos(rows), productsOutsidePlan(rows.map((r) => r.store.id))]);
  const deals = rows
    .filter((r) => !broken.has(r.id) && !outside.has(r.id) && !soldPiece(r))
    .map((r) => toTile(r, now))
    .filter((d): d is DealData => d.promoPrice != null)
    .sort((a, b) => Number(openNow(b.store)) - Number(openNow(a.store)) || b.offPct - a.offPct);
  return capPerStore(deals, 2, take);
}

export const TOP_DAYS = 30;

export type PhotoTile = ProductTileData & {
  orders: number;
  featured: boolean;
  off: string | null;
  /** arte com texto por cima (lib/photo-look); foto ainda não lida conta como limpa */
  flyer?: boolean;
  /** a foto já foi lida */
  seen?: boolean;
};

/** Produto fora do horário dele (almoço só até as 14h): diz quando é vendido. Serviço e encomenda não têm essa regra. */
function offHours(r: { saleHours: unknown; leadTimeDays: number | null; store: { state: string; offersServices: boolean; category: { slug: string } } }, now: Date): string | null {
  if (r.leadTimeDays || storeKindOf({ categorySlug: r.store.category.slug, offersServices: r.store.offersServices }) === "service") return null;
  const w = parseSaleHours(r.saleHours);
  return !w || onSaleAt([w], now, storeZone(r.store.state)) ? null : saleWindowText(w);
}

/**
 * Todos os produtos com foto da cidade, na ordem do cardápio (a vitrine do Início escolhe e ordena,
 * em lib/home-shelves). Sem remédio de receita (Anvisa) e sem combo que não dá para comprar.
 */
export function getPhotoTiles(city: ServedCity): Promise<PhotoTile[]> {
  return memo(`photo-tiles:${city.slug}`, async () => {
    const now = new Date();
    const visible = await listingStoreWhere(city);
    const rows = await db.product.findMany({
      where: { available: true, requiresPrescription: false, imageUrl: { not: null }, store: visible },
      select: { ...tileSelect, featured: true, saleHours: true, leadTimeDays: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: 1000,
    });
    if (!rows.length) return [];
    // conta só os produtos da vitrine: os apagados e esgotados não tomam a vez de ninguém
    const groups = await db.storeEvent.groupBy({
      by: ["refId"],
      where: { type: "PRODUCT_ORDER", createdAt: { gte: new Date(now.getTime() - TOP_DAYS * 86_400_000) }, refId: { in: rows.map((r) => r.id) } },
      _count: { _all: true },
    });
    const orders = new Map(groups.map((g) => [g.refId, g._count._all]));
    const [broken, outside, looks] = await Promise.all([
      brokenCombos(rows),
      productsOutsidePlan(rows.map((r) => r.store.id)),
      db.photoLook.findMany({ where: { url: { in: rows.map((r) => r.imageUrl!) } }, select: { url: true, flyer: true } }),
    ]);
    const flyers = new Map(looks.map((l) => [l.url, l.flyer === true]));
    return rows
      .filter((r) => r.imageUrl && !broken.has(r.id) && !outside.has(r.id) && !soldPiece(r))
      .map((r) => ({ ...toTile(r, now), orders: orders.get(r.id) ?? 0, featured: r.featured, off: offHours(r, now), flyer: flyers.get(r.imageUrl!) ?? false, seen: flyers.has(r.imageUrl!) }));
  });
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
