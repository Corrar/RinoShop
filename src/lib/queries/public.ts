import "server-only";

import { publicStoreGeo, type Point } from "@/lib/distance";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { currentCity, listingStoreWhere } from "@/lib/city";
import type { ServedCity } from "@/lib/served-cities";
import { memo } from "@/lib/public-cache";
import { openState } from "@/lib/hours";
import { storeZone } from "@/lib/store-zone";
import { brokenCombos } from "@/lib/combo-server";
import { EVENT_SOURCES, type AdType, type EventSource } from "@/lib/constants";
import { normalize, splitTags } from "@/lib/utils";
import { getTopProducts } from "./product-tiles";
export { listingStoreWhere };
export { recordStoreView } from "./store-views";

export type { DealData, ProductTileData } from "./product-tiles";
export { getDailyDeals, TOP_DAYS, getProductExtras } from "./product-tiles";
export { getTopProducts };
import type { CategoryLite } from "./category-lite";
export type { CategoryLite };
/* ==========================================================================
   Consultas do app público (consumidor). Tudo aqui respeita visibleStoreWhere().
   ========================================================================== */

const DAY = 86_400_000;
/** Lojas criadas há menos de N dias recebem o selo "Novo" */
export const NEW_STORE_DAYS = 30;


export type StoreCardData = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl: string | null;
  coverUrl: string | null;
  brandColor: string;
  verified: boolean;
  ratingAvg: number;
  ratingCount: number;
  neighborhood: string;
  deliveryAvailable: boolean;
  deliveryFee: number | null;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  priceLevel: number;
  open: boolean;
  openLabel: string;
  isNew: boolean;
  createdAt: Date;
  category: CategoryLite;
  /** segunda categoria (a loja também aparece no filtro dela) */
  extraCategorySlug: string | null;
  couponCount: number;
  /** retirada no balcão (garagem sem produto à venda não tem sacola: nunca) */
  pickupAvailable: boolean;
  /** vende veículos (pode vender produtos também, aí a retirada vale) */
  sellsVehicles: boolean;
  /** tags da loja (para sub-filtros de categoria) */
  tags: string[];
  /** melhor cupom ativo (para o selo da linha/card) */
  topCoupon: { discountType: string; discountValue: number } | null;
  /** ponto da loja, arredondado (~100 m), só com endereço público: "1,2 km" no cartão */
  geo: Point | null;
};

/**
 * Cupom válido agora (o limite de usos é checado em memória com couponHasUses).
 * Cupom pessoal (indicação) fica de fora, a não ser que `viewerId` diga de quem são os que podem entrar.
 */
export function activeCouponWhere(now = new Date(), viewerId?: string | null): Prisma.CouponWhereInput {
  return {
    active: true,
    ...(viewerId ? { OR: [{ userId: null }, { userId: viewerId }] } : { userId: null }),
    startsAt: { lte: now },
    AND: [
      { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      // esgotado: todas as unidades já foram pegas
      { OR: [{ maxUses: null }, { uses: { lt: db.coupon.fields.maxUses } }] },
    ],
  };
}

export const couponHasUses = (c: { maxUses: number | null; uses: number }) => c.maxUses == null || c.uses < c.maxUses;

export function storeCardSelect(now = new Date()) {
  return {
    id: true,
    slug: true,
    name: true,
    tagline: true,
    logoUrl: true,
    coverUrl: true,
    brandColor: true,
    verified: true,
    ratingAvg: true,
    ratingCount: true,
    neighborhood: true,
    deliveryAvailable: true,
    deliveryFee: true,
    deliveryTimeMin: true,
    deliveryTimeMax: true,
    priceLevel: true,
    openingHours: true,
    state: true,
    createdAt: true,
    category: { select: { slug: true, name: true, color: true, icon: true } },
    extraCategory: { select: { slug: true } },
    pickupAvailable: true,
    sellsVehicles: true,
    address: true,
    latitude: true,
    longitude: true,
    _count: { select: { coupons: { where: activeCouponWhere(now) }, products: { where: { available: true } } } },
  } satisfies Prisma.StoreSelect;
}

/**
 * Seleção completa do card: inclui tags e o melhor cupom. Fica separada de
 * storeCardSelect porque o índice da busca seleciona `tags`/`coupons` com outro formato.
 */
export function storeCardSelectFull(now = new Date()) {
  return {
    ...storeCardSelect(now),
    tags: true,
    coupons: {
      where: activeCouponWhere(now),
      select: { discountType: true, discountValue: true, maxUses: true, uses: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    },
  } satisfies Prisma.StoreSelect;
}

export type StoreCardRow = Prisma.StoreGetPayload<{ select: ReturnType<typeof storeCardSelect> }>;

type CardExtras = {
  tags?: string;
  coupons?: { discountType: string; discountValue: number; maxUses: number | null; uses: number }[];
};

export function toStoreCard(row: StoreCardRow & CardExtras, now = new Date()): StoreCardData {
  const state = openState(row.openingHours, now, storeZone(row.state));
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    logoUrl: row.logoUrl,
    coverUrl: row.coverUrl,
    brandColor: row.brandColor,
    verified: row.verified,
    ratingAvg: row.ratingAvg,
    ratingCount: row.ratingCount,
    neighborhood: row.neighborhood,
    deliveryAvailable: row.deliveryAvailable,
    deliveryFee: row.deliveryFee,
    deliveryTimeMin: row.deliveryTimeMin,
    deliveryTimeMax: row.deliveryTimeMax,
    priceLevel: row.priceLevel,
    open: state.open,
    openLabel: state.label,
    isNew: now.getTime() - row.createdAt.getTime() < NEW_STORE_DAYS * DAY,
    createdAt: row.createdAt,
    category: row.category,
    extraCategorySlug: row.extraCategory?.slug ?? null,
    couponCount: row._count.coupons,
    // mesma regra do isGarageOnly: sem produto à venda, a garagem não tem o que retirar
    pickupAvailable: row.pickupAvailable && !(row.sellsVehicles && row._count.products === 0),
    sellsVehicles: row.sellsVehicles,
    tags: splitTags(row.tags),
    topCoupon: row.coupons ? bestCoupon(row.coupons.filter(couponHasUses)) : null,
    geo: publicStoreGeo(row),
  };
}

/** Cupom mais atraente para exibir no selo (porcentagem > valor > frete > brinde) */
function bestCoupon(list: { discountType: string; discountValue: number }[]) {
  const rank = (c: { discountType: string; discountValue: number }) =>
    c.discountType === "PERCENT"
      ? 3000 + c.discountValue
      : c.discountType === "FIXED"
        ? 2000 + c.discountValue / 100
        : c.discountType === "FREE_DELIVERY"
          ? 1000
          : 0;
  const best = [...list].sort((a, b) => rank(b) - rank(a))[0];
  return best ? { discountType: best.discountType, discountValue: best.discountValue } : null;
}

/** Normaliza o parâmetro ?from= para uma origem de métrica válida */
export function parseSource(from: unknown): EventSource {
  const v = typeof from === "string" ? from.toUpperCase() : "";
  return (EVENT_SOURCES as readonly string[]).includes(v) ? (v as EventSource) : "DIRECT";
}

/* ----------------------------- destaques pagos ---------------------------- */

async function activePromotionWhere(type: AdType, now = new Date()): Promise<Prisma.PromotionWhereInput> {
  return {
    status: "ACTIVE",
    startsAt: { lte: now },
    endsAt: { gte: now },
    adProduct: { type, active: true },
    store: await listingStoreWhere(),
  };
}

export type HeroSlide = {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  bgColor: string;
  ctaLabel: string;
  couponCode: string | null;
  store: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    categoryName: string;
    categorySlug: string;
    categoryIcon: string;
  };
};

export async function getHeroSlides(): Promise<HeroSlide[]> {
  const now = new Date();
  const rows = await db.promotion.findMany({
    where: await activePromotionWhere("HOME_HERO", now),
    orderBy: [{ startsAt: "desc" }],
    take: 8,
    include: {
      coupon: { select: { code: true } },
      store: {
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
          brandColor: true,
          category: { select: { name: true, slug: true, icon: true } },
        },
      },
    },
  });
  return rows.map((p) => ({
    id: p.id,
    title: p.title,
    subtitle: p.subtitle,
    imageUrl: p.imageUrl,
    bgColor: p.bgColor,
    ctaLabel: p.ctaLabel,
    couponCode: p.coupon?.code ?? null,
    store: {
      id: p.store.id,
      slug: p.store.slug,
      name: p.store.name,
      logoUrl: p.store.logoUrl,
      brandColor: p.store.brandColor,
      categoryName: p.store.category.name,
      categorySlug: p.store.category.slug,
      categoryIcon: p.store.category.icon,
    },
  }));
}

export type PromotedStore = { promotionId: string; title: string; subtitle: string; bgColor: string; store: StoreCardData };

async function promotedStores(type: AdType, extra?: Prisma.PromotionWhereInput, take = 8): Promise<PromotedStore[]> {
  const now = new Date();
  const where = await activePromotionWhere(type, now);
  const rows = await db.promotion.findMany({
    where: extra ? { AND: [where, extra] } : where,
    orderBy: [{ startsAt: "desc" }],
    take,
    include: { store: { select: storeCardSelectFull(now) } },
  });
  const seen = new Set<string>();
  const out: PromotedStore[] = [];
  for (const p of rows) {
    if (seen.has(p.storeId)) continue;
    seen.add(p.storeId);
    out.push({ promotionId: p.id, title: p.title, subtitle: p.subtitle, bgColor: p.bgColor, store: toStoreCard(p.store, now) });
  }
  return out;
}

export const getFeaturedStores = () => promotedStores("HOME_FEATURED");
export const getCategoryTop = (categoryId: string) => promotedStores("CATEGORY_TOP", { store: { categoryId } }, 2);

/* -------------------------------- categorias ------------------------------- */

export type CategoryWithCount = CategoryLite & { id: string; count: number };

export const getCategories = cache(async (): Promise<CategoryWithCount[]> => {
  const city = await currentCity();
  return memo(`categories:${city.slug}`, () => loadCategories(city));
});

async function loadCategories(city: ServedCity): Promise<CategoryWithCount[]> {
  const visible = await listingStoreWhere(city);
  const cats = await db.category.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      color: true,
      icon: true,
      // segunda categoria também conta: a loja aparece nas duas
      _count: { select: { stores: { where: visible }, extraStores: { where: visible } } },
    },
  });
  return cats.map(({ _count, ...c }) => ({ ...c, count: _count.stores + _count.extraStores }));
}

/* ---------------------------------- lojas ---------------------------------- */

/**
 * Todas as lojas visíveis em formato de card (o volume de uma cidade é pequeno).
 * Sem filtro, vem do cache curto em memória: não altere o array nem os objetos devolvidos.
 */
export const getAllStoreCards = cache(async (where?: Prisma.StoreWhereInput): Promise<StoreCardData[]> => {
  const city = await currentCity();
  return where ? loadStoreCards(city, where) : memo(`store-cards:${city.slug}`, () => loadStoreCards(city));
});

async function loadStoreCards(city: ServedCity, where?: Prisma.StoreWhereInput): Promise<StoreCardData[]> {
  const now = new Date();
  const visible = await listingStoreWhere(city);
  const rows = await db.store.findMany({
    where: where ? { AND: [visible, where] } : visible,
    select: storeCardSelectFull(now),
    orderBy: [{ ratingAvg: "desc" }, { ratingCount: "desc" }],
    take: 500,
  });
  return rows.map((r) => toStoreCard(r, now));
}

export type StoreSort = "relevancia" | "avaliacao" | "nome" | "rapida" | "taxa";

export type StoreFilters = {
  open?: boolean;
  delivery?: boolean;
  coupon?: boolean;
  /** entrega com taxa zero */
  freeDelivery?: boolean;
  /** retirada no local */
  pickup?: boolean;
  verified?: boolean;
  /** tag da loja (comparação sem acento) */
  tag?: string | null;
  sort?: StoreSort;
  /** lojas abertas primeiro (padrão das listas estilo iFood) */
  openFirst?: boolean;
};

const deliveryMinutes = (s: StoreCardData) =>
  s.deliveryAvailable ? (s.deliveryTimeMin ?? s.deliveryTimeMax ?? 999) : Infinity;
const deliveryFeeOf = (s: StoreCardData) => (s.deliveryAvailable ? (s.deliveryFee ?? 999_99) : Infinity);

export function storeHasTag(s: StoreCardData, tag: string) {
  const t = normalize(tag);
  return s.tags.some((x) => normalize(x) === t);
}

/** Ordena uma lista de lojas conforme o critério (sem filtrar) */
export function sortStores<T extends StoreCardData>(list: T[], sort: StoreSort | undefined): T[] {
  if (sort === "avaliacao") return [...list].sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount);
  if (sort === "nome") return [...list].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  if (sort === "rapida")
    return [...list].sort((a, b) => deliveryMinutes(a) - deliveryMinutes(b) || storeQuality(b) - storeQuality(a));
  if (sort === "taxa")
    return [...list].sort((a, b) => deliveryFeeOf(a) - deliveryFeeOf(b) || storeQuality(b) - storeQuality(a));
  return list;
}

export function applyStoreFilters<T extends StoreCardData>(stores: T[], f: StoreFilters): T[] {
  let list = stores.filter(
    (s) =>
      (!f.open || s.open) &&
      (!f.delivery || s.deliveryAvailable) &&
      (!f.coupon || s.couponCount > 0) &&
      (!f.freeDelivery || (s.deliveryAvailable && s.deliveryFee === 0)) &&
      (!f.pickup || s.pickupAvailable) &&
      (!f.verified || s.verified) &&
      (!f.tag || storeHasTag(s, f.tag)),
  );
  list = sortStores(list, f.sort);
  if (f.openFirst) {
    // ordenação estável: mantém a ordem escolhida dentro de abertas/fechadas
    list = [...list.filter((s) => s.open), ...list.filter((s) => !s.open)];
  }
  return list;
}

/** Tags mais comuns entre as lojas (sub-filtros da categoria) */
export function popularTags(stores: StoreCardData[], take = 10): { tag: string; count: number }[] {
  const counts = new Map<string, { tag: string; count: number }>();
  for (const s of stores) {
    for (const t of new Set(s.tags.map((x) => x.trim()).filter(Boolean))) {
      const k = normalize(t);
      const cur = counts.get(k);
      if (cur) cur.count++;
      else counts.set(k, { tag: t, count: 1 });
    }
  }
  // empate: mantém a ordem de aparição (as lojas chegam ordenadas por qualidade)
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, take);
}

/** Ranking "bom para mostrar": verificada, aberta e bem avaliada sobem */
export function storeQuality(s: StoreCardData) {
  return (
    s.ratingAvg * Math.log2(2 + s.ratingCount) + (s.verified ? 1.2 : 0) + (s.open ? 1.5 : 0) + (s.couponCount ? 0.6 : 0)
  );
}

export async function getHomeData() {
  // home enxuta: o "Top 10" já completa com as promoções das lojas (sem "Ofertas do dia" à parte)
  const [slides, featured, categories, stores, coupons, top] = await Promise.all([
    getHeroSlides(),
    getFeaturedStores(),
    getCategories(),
    getAllStoreCards(),
    // todos os cupons: o total do "N cupons" bate com /cupons; a vitrine mostra 12
    getActiveCoupons(200),
    getTopProducts(10),
  ]);
  const byQuality = [...stores].sort((a, b) => storeQuality(b) - storeQuality(a));
  const openNow = byQuality.filter((s) => s.open);
  const topRated = [...stores]
    .filter((s) => s.ratingCount >= 2)
    .sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount);
  const newest = [...stores].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const delivery = byQuality.filter((s) => s.deliveryAvailable);
  return {
    slides,
    featured,
    top,
    /** todas as lojas visíveis, já ordenadas por qualidade (lista principal) */
    stores: byQuality,
    categories: categories.filter((c) => c.count > 0),
    coupons: coupons.slice(0, 12),
    counts: { stores: stores.length, open: openNow.length, delivery: delivery.length, coupons: coupons.length },
    openNow: openNow.slice(0, 12),
    topRated: topRated.slice(0, 12),
    newest: newest.slice(0, 12),
    delivery: delivery.slice(0, 12),
  };
}

/* ------------------------------ ofertas do dia ----------------------------- */

export type CouponCardData = {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrder: number | null;
  /** boas-vindas: só no primeiro pedido do cliente na loja */
  firstOrderOnly: boolean;
  endsAt: Date | null;
  store: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    /** UF: o último dia do cupom é no relógio da loja (storeZone) */
    state: string;
    category: CategoryLite;
    /** segunda categoria (o cupom também vale no filtro dela) */
    extraCategorySlug: string | null;
  };
};

export async function getActiveCoupons(take = 200, categorySlug?: string, city?: ServedCity): Promise<CouponCardData[]> {
  const visible = await listingStoreWhere(city);
  // a categoria vale como principal ou segunda (igual à página da categoria)
  const inCategory: Prisma.StoreWhereInput = { OR: [{ category: { slug: categorySlug } }, { extraCategory: { slug: categorySlug } }] };
  return couponCards(categorySlug ? { AND: [visible, inCategory] } : visible, take);
}

/** Há algum cupom valendo na cidade? (o pontinho do sino só acende quando há) */
export function hasActiveCoupons(city: ServedCity): Promise<boolean> {
  // roda em toda página pública: guardado como as categorias; se falhar, só não acende o ponto
  return memo(`has-coupons:${city.slug}`, async () => {
    const store = await listingStoreWhere(city);
    const hit = await db.coupon.findFirst({ where: { ...activeCouponWhere(new Date()), store }, select: { id: true } });
    return Boolean(hit);
  }).catch(() => false);
}

/** Cupons ativos de lojas escolhidas (favoritas), de qualquer cidade, como a lista de favoritas */
export async function getCouponsForStores(storeIds: string[], take = 200): Promise<CouponCardData[]> {
  if (storeIds.length === 0) return [];
  const visible = await visibleStoreWhere();
  return couponCards({ AND: [visible, { id: { in: storeIds } }] }, take);
}

async function couponCards(store: Prisma.StoreWhereInput, take: number): Promise<CouponCardData[]> {
  const now = new Date();
  const rows = await db.coupon.findMany({
    where: {
      ...activeCouponWhere(now),
      store,
    },
    orderBy: [{ endsAt: "asc" }, { createdAt: "desc" }],
    take: take * 2,
    include: {
      store: {
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
          brandColor: true,
          state: true,
          category: { select: { slug: true, name: true, color: true, icon: true } },
          extraCategory: { select: { slug: true } },
        },
      },
    },
  });
  return rows
    .filter(couponHasUses)
    .slice(0, take)
    .map(({ store: { extraCategory, ...store }, ...c }) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      minOrder: c.minOrder,
      firstOrderOnly: c.firstOrderOnly,
      endsAt: c.endsAt,
      store: { ...store, extraCategorySlug: extraCategory?.slug ?? null },
    }));
}

/* ------------------------------ página da loja ----------------------------- */

export const getStorePage = cache(async (slug: string) => {
  const now = new Date();
  const visible = await visibleStoreWhere();
  const store = await db.store.findFirst({
    where: { AND: [visible, { slug }] },
    include: {
      category: { select: { id: true, slug: true, name: true, color: true, icon: true } },
      products: { where: { available: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      coupons: { where: activeCouponWhere(now), orderBy: { endsAt: "asc" } },
      reviews: {
        // oculta pela moderação não aparece
        where: { hiddenAt: null },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { user: { select: { id: true, name: true } } },
      },
    },
  });
  if (!store) return null;
  // combo com item em falta sai junto com os esgotados (prévia do link e dados do Google)
  const broken = await brokenCombos(store.products.map((p) => ({ id: p.id, comboItems: p.comboItems, store })));
  return { ...store, products: store.products.filter((p) => !broken.has(p.id)), coupons: store.coupons.filter(couponHasUses) };
});

export type StorePageData = NonNullable<Awaited<ReturnType<typeof getStorePage>>>;

/** Só confere se a loja está no ar (consulta leve, para o 404 sair antes do esqueleto da página) */
export const storeIsVisible = cache(async (slug: string) => {
  const visible = await visibleStoreWhere();
  return Boolean(await db.store.findFirst({ where: { AND: [visible, { slug }] }, select: { id: true } }));
});

/** Lojas parecidas (mesma categoria) para o rodapé da página da loja */
export async function getSimilarStores(storeId: string, categorySlug: string, take = 8) {
  const stores = await getAllStoreCards();
  return stores
    .filter((s) => s.id !== storeId && s.category.slug === categorySlug)
    .sort((a, b) => storeQuality(b) - storeQuality(a))
    .slice(0, take);
}

/* -------------------------------- favoritos -------------------------------- */

export async function getFavoriteIds(userId: string | null | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  const rows = await db.favorite.findMany({ where: { userId }, select: { storeId: true } });
  return new Set(rows.map((r) => r.storeId));
}

export async function getFavoriteStores(userId: string): Promise<StoreCardData[]> {
  const now = new Date();
  const visible = await visibleStoreWhere();
  const rows = await db.favorite.findMany({
    where: { userId, store: visible },
    orderBy: { createdAt: "desc" },
    select: { store: { select: storeCardSelectFull(now) } },
  });
  return rows.map((r) => toStoreCard(r.store, now));
}

/* ------------------------ VIEW (uma vez por visita) ------------------------ */
