import "server-only";

import { publicStoreGeo, type Point } from "@/lib/distance";
import { bagWhere } from "./app-orders";
import { activeDealWhere, dealSelect, usableDeals } from "./deals";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { productsOutsidePlan, visibleStoreWhere } from "@/lib/billing";
import { currentCity, listingStoreWhere } from "@/lib/city";
import { servedCityByName, type ServedCity } from "@/lib/served-cities";
import { memo } from "@/lib/public-cache";
import { freeDelivery, storeFeeRange, type FeeRange } from "@/lib/delivery-text";
import { closedByHours, openNow, openState } from "@/lib/hours";
import { acceptingNow, resumeText } from "@/lib/order-pause";
import { storeZone } from "@/lib/store-zone";
import type { Deal } from "@/lib/deal";
import { todayDealText } from "@/lib/deal-today";
import { storeKindOf, type StoreKind } from "@/lib/verticals";
import { brokenCombos } from "@/lib/combo-server";
import { EVENT_SOURCES, type AdType, type EventSource } from "@/lib/constants";
import { normalize, splitTags } from "@/lib/utils";
import { getPhotoTiles } from "./product-tiles";
export { listingStoreWhere };
export { recordStoreView } from "./store-views";

export type { DealData, PhotoTile, ProductTileData } from "./product-tiles";
export { getDailyDeals, TOP_DAYS, getProductExtras } from "./product-tiles";
export { getPhotoTiles };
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
  /** menor e maior taxa, com as taxas por bairro (freeDelivery diz se é grátis para todos) */
  feeRange: FeeRange;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  priceLevel: number;
  open: boolean;
  openLabel: string;
  /** dentro do horário, mas a loja pausou os pedidos pelo app */
  paused: boolean;
  /** "volta às 14:40" (pausa com hora para acabar) */
  pausedLabel: string | null;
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
  /** serviço diz onde atende ("No local", "No seu endereço") no lugar de retirada e entrega */
  kind: StoreKind;
  /** tags da loja (para sub-filtros de categoria) */
  tags: string[];
  /** melhor cupom ativo (para o selo da linha/card) */
  topCoupon: { discountType: string; discountValue: number } | null;
  /** promoção do dia que vale hoje, para a linha verde: "Hoje: R$ 5 OFF" */
  todayDeal: string | null;
  /** ponto da loja, arredondado (~100 m), só com endereço público: "1,2 km" no cartão */
  geo: Point | null;
};

/**
 * Cupom que o cliente consegue usar agora (o limite de usos é checado em memória com couponHasUses): válido, em
 * loja com algo para pôr na sacola. Só veículos, tudo sob consulta, só curso ou só remédio com receita: não há onde usar.
 */
export function activeCouponWhere(now = new Date(), viewerId?: string | null): Prisma.CouponWhereInput {
  const bag: Prisma.CouponWhereInput = { store: { products: { some: { available: true, ...bagWhere } } } };
  const valid = validCouponWhere(now, viewerId);
  // `startsAt` fica solto, fora do AND: o anúncio tira só ele (ver adCoupons)
  return { ...valid, AND: [{ AND: valid.AND }, bag] };
}

/**
 * Cupom valendo do lado do lojista: ativo, no prazo e com o que descontar, mesmo que ele ainda não tenha cadastrado produtos.
 * Cupom pessoal (indicação) fica de fora, a não ser que `viewerId` diga de quem são os que podem entrar.
 */
export function validCouponWhere(now = new Date(), viewerId?: string | null): Prisma.CouponWhereInput {
  return {
    active: true,
    ...(viewerId ? { OR: [{ userId: null }, { userId: viewerId }] } : { userId: null }),
    startsAt: { lte: now },
    AND: [
      { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      // esgotado: todas as unidades já foram pegas
      { OR: [{ maxUses: null }, { uses: { lt: db.coupon.fields.maxUses } }] },
      // entrega grátis só serve onde a entrega é cobrada de alguém: loja que não entrega, que já é grátis
      // ou com a taxa a combinar não tem o que descontar (a sacola recusa, ver evaluateCoupon)
      {
        OR: [
          { discountType: { not: "FREE_DELIVERY" } },
          { store: { deliveryAvailable: true, OR: [{ deliveryZonesOnly: false, deliveryFee: { gt: 0 } }, { NOT: { deliveryZones: { equals: [] } } }] } },
        ],
      },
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
    deliveryZones: true,
    deliveryZonesOnly: true,
    deliveryTimeMin: true,
    deliveryTimeMax: true,
    priceLevel: true,
    openingHours: true,
    acceptingOrders: true,
    pausedUntil: true,
    state: true,
    createdAt: true,
    category: { select: { slug: true, name: true, color: true, icon: true } },
    extraCategory: { select: { slug: true } },
    pickupAvailable: true,
    sellsVehicles: true,
    offersServices: true,
    address: true,
    latitude: true,
    longitude: true,
    // as ligadas, de qualquer dia: a de hoje é escolhida na leitura (o cartão fica guardado em cache)
    deals: { where: activeDealWhere, select: dealSelect },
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

type FullCardRow = Prisma.StoreGetPayload<{ select: ReturnType<typeof storeCardSelect> }>;
export type StoreCardRow = Omit<FullCardRow, "deals"> & Partial<Pick<FullCardRow, "deals">>;

/** A promoção de hoje na linha verde; com os pedidos pausados não há como usar */
const cardDeal = (deals: readonly Deal[], row: Pick<StoreCardRow, "openingHours" | "state">, paused: boolean, now: Date) =>
  paused || !deals.length ? null : todayDealText(deals, { openingHours: row.openingHours, tz: storeZone(row.state) }, now);

type CardExtras = {
  tags?: string;
  coupons?: { discountType: string; discountValue: number; maxUses: number | null; uses: number }[];
};

export function toStoreCard(row: StoreCardRow & CardExtras, now = new Date()): StoreCardData {
  const tz = storeZone(row.state);
  const state = openState(row.openingHours, now, tz);
  // garagem sem produto à venda não recebe pedido pelo app: não tem o que pausar nem retirar (isGarageOnly)
  const garage = row.sellsVehicles && row._count.products === 0;
  const paused = !garage && !acceptingNow(row, now) && !closedByHours({ open: state.open, openLabel: state.label });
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
    feeRange: storeFeeRange(row),
    deliveryTimeMin: row.deliveryTimeMin,
    deliveryTimeMax: row.deliveryTimeMax,
    priceLevel: row.priceLevel,
    open: state.open,
    openLabel: state.label,
    paused,
    pausedLabel: paused ? resumeText(row, now, tz) : null,
    isNew: now.getTime() - row.createdAt.getTime() < NEW_STORE_DAYS * DAY,
    createdAt: row.createdAt,
    category: row.category,
    extraCategorySlug: row.extraCategory?.slug ?? null,
    couponCount: row._count.coupons,
    pickupAvailable: row.pickupAvailable && !garage,
    sellsVehicles: row.sellsVehicles,
    kind: storeKindOf({ categorySlug: row.category.slug, offersServices: row.offersServices }),
    tags: splitTags(row.tags),
    topCoupon: row.coupons ? bestCoupon(row.coupons.filter(couponHasUses)) : null,
    todayDeal: cardDeal(usableDeals(row.deals ?? []), row, paused, now),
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
    adProduct: { type },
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
  // o anúncio mostra o código: cupom pausado, esgotado ou vencido sai do banner
  const codes = new Map(
    (await db.coupon.findMany({ where: { id: { in: rows.flatMap((p) => p.couponId ?? []) }, ...activeCouponWhere(now) }, select: { id: true, code: true } })).map((c) => [c.id, c.code]),
  );
  return rows.map((p) => ({
    id: p.id,
    title: p.title,
    subtitle: p.subtitle,
    imageUrl: p.imageUrl,
    bgColor: p.bgColor,
    ctaLabel: p.ctaLabel,
    couponCode: (p.couponId && codes.get(p.couponId)) || null,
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
  return where ? (await loadStoreCards(city, where)).map((c) => c.card) : cityStoreCards(city);
});

/** Os cartões das lojas de uma cidade, mesmo que não seja a escolhida no app */
export async function cityStoreCards(city: ServedCity): Promise<StoreCardData[]> {
  const cards = await memo(`store-cards:${city.slug}`, () => loadStoreCards(city));
  const now = new Date();
  // a promoção do dia vira à meia-noite, e não quando o cache vencer
  return cards.map(({ card, deals, clock }) => (deals.length ? { ...card, todayDeal: cardDeal(deals, clock, card.paused, now) } : card));
}

/** `deals` e `clock`: o que falta para refazer a promoção do dia na leitura */
async function loadStoreCards(city: ServedCity, where?: Prisma.StoreWhereInput): Promise<{ card: StoreCardData; deals: Deal[]; clock: Pick<StoreCardRow, "openingHours" | "state"> }[]> {
  const now = new Date();
  const visible = await listingStoreWhere(city);
  const rows = await db.store.findMany({
    where: where ? { AND: [visible, where] } : visible,
    select: storeCardSelectFull(now),
    orderBy: [{ ratingAvg: "desc" }, { ratingCount: "desc" }],
    take: 500,
  });
  return rows.map((r) => ({ card: toStoreCard(r, now), deals: usableDeals(r.deals), clock: { openingHours: r.openingHours, state: r.state } }));
}

export type StoreSort = "relevancia" | "avaliacao" | "nome" | "rapida" | "taxa";

export type StoreFilters = {
  open?: boolean;
  delivery?: boolean;
  coupon?: boolean;
  /** entrega com taxa zero em todos os bairros da loja */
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

/** Dá para retirar na loja. Serviço usa o mesmo campo para "atende no local": não há o que retirar */
export const picksUp = (s: StoreCardData) => s.pickupAvailable && s.kind !== "service";

const deliveryMinutes = (s: StoreCardData) =>
  s.deliveryAvailable ? (s.deliveryTimeMin ?? s.deliveryTimeMax ?? 999) : Infinity;
const deliveryFeeOf = (s: StoreCardData, end: keyof FeeRange) => (s.deliveryAvailable ? (s.feeRange[end] ?? 999_99) : Infinity);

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
    // empate na menor taxa: a que cobra menos no bairro mais caro (grátis para todos antes de grátis em um bairro)
    return [...list].sort(
      (a, b) => deliveryFeeOf(a, "min") - deliveryFeeOf(b, "min") || deliveryFeeOf(a, "max") - deliveryFeeOf(b, "max") || storeQuality(b) - storeQuality(a),
    );
  return list;
}

export function applyStoreFilters<T extends StoreCardData>(stores: T[], f: StoreFilters): T[] {
  let list = stores.filter(
    (s) =>
      (!f.open || openNow(s)) &&
      (!f.delivery || s.deliveryAvailable) &&
      (!f.coupon || s.couponCount > 0) &&
      (!f.freeDelivery || freeDelivery(s)) &&
      (!f.pickup || picksUp(s)) &&
      (!f.verified || s.verified) &&
      (!f.tag || storeHasTag(s, f.tag)),
  );
  list = sortStores(list, f.sort);
  if (f.openFirst) {
    // ordenação estável: mantém a ordem escolhida dentro de abertas/fechadas
    list = [...list.filter(openNow), ...list.filter((s) => !openNow(s))];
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
    s.ratingAvg * Math.log2(2 + s.ratingCount) + (s.verified ? 1.2 : 0) + (openNow(s) ? 1.5 : 0) + (s.couponCount || s.todayDeal ? 0.6 : 0)
  );
}

export async function getHomeData() {
  const city = await currentCity();
  const [slides, featured, categories, stores, coupons, photos] = await Promise.all([
    getHeroSlides(),
    getFeaturedStores(),
    getCategories(),
    getAllStoreCards(),
    // todos os cupons: o total do "Ver os N" bate com /cupons
    getActiveCoupons(200),
    getPhotoTiles(city),
  ]);
  return {
    slides,
    featured,
    /** todos os produtos com foto (a vitrine escolhe em lib/home-shelves) */
    photos,
    /** todas as lojas visíveis, já ordenadas por qualidade (lista principal) */
    stores: [...stores].sort((a, b) => storeQuality(b) - storeQuality(a)),
    categories: categories.filter((c) => c.count > 0),
    coupons,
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
  /** uma vez por cliente: só vale para quem entra na conta */
  oncePerCustomer: boolean;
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
    /** serviço: a taxa é de deslocamento, e não de entrega */
    kind: StoreKind;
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
          offersServices: true,
          category: { select: { slug: true, name: true, color: true, icon: true } },
          extraCategory: { select: { slug: true } },
        },
      },
    },
  });
  return rows
    .filter(couponHasUses)
    .slice(0, take)
    .map(({ store: { extraCategory, offersServices, ...store }, ...c }) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      minOrder: c.minOrder,
      oncePerCustomer: c.oncePerCustomer,
      firstOrderOnly: c.firstOrderOnly,
      endsAt: c.endsAt,
      store: { ...store, kind: storeKindOf({ categorySlug: store.category.slug, offersServices }), extraCategorySlug: extraCategory?.slug ?? null },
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
      deals: { where: { active: true }, orderBy: { createdAt: "asc" } },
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
  const [broken, outside] = await Promise.all([brokenCombos(store.products.map((p) => ({ id: p.id, options: p.options, comboItems: p.comboItems, store }))), productsOutsidePlan([store.id])]);
  return { ...store, products: store.products.filter((p) => !broken.has(p.id) && !outside.has(p.id)), coupons: store.coupons.filter(couponHasUses) };
});

export type StorePageData = NonNullable<Awaited<ReturnType<typeof getStorePage>>>;

/** Só confere se a loja está no ar (consulta leve, para o 404 sair antes do esqueleto da página) */
export const storeIsVisible = cache(async (slug: string) => {
  const visible = await visibleStoreWhere();
  return Boolean(await db.store.findFirst({ where: { AND: [visible, { slug }] }, select: { id: true } }));
});

/**
 * Lojas parecidas (mesma categoria) para o rodapé da página da loja. Valem as da cidade da loja aberta,
 * não as da escolhida: o link chega pelo WhatsApp a quem ainda não escolheu nenhuma.
 */
export async function getSimilarStores(store: { id: string; city: string; state: string; category: { slug: string } }, take = 8) {
  const city = servedCityByName(store.city, store.state);
  const [stores, chosen] = await Promise.all([city ? cityStoreCards(city) : [], currentCity()]);
  return {
    stores: stores
      .filter((s) => s.id !== store.id && s.category.slug === store.category.slug)
      .sort((a, b) => storeQuality(b) - storeQuality(a))
      .slice(0, take),
    /** a página da categoria mostra a cidade escolhida: "Ver mais" só serve quando é a mesma */
    inChosenCity: city?.slug === chosen.slug,
  };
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
