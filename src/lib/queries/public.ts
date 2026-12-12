import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { memo } from "@/lib/public-cache";
import { openState } from "@/lib/hours";
import { EVENT_SOURCES, type AdType, type EventSource } from "@/lib/constants";
import { trackEvent } from "@/lib/analytics";
import { normalize, splitTags } from "@/lib/utils";

/* ==========================================================================
   Consultas do app público (consumidor). Tudo aqui respeita visibleStoreWhere().
   ========================================================================== */

const DAY = 86_400_000;
/** Lojas criadas há menos de N dias recebem o selo "Novo" */
export const NEW_STORE_DAYS = 30;

export type CategoryLite = { slug: string; name: string; color: string; icon: string };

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
  couponCount: number;
  /** retirada no balcão */
  pickupAvailable: boolean;
  /** tags da loja (para sub-filtros de categoria) */
  tags: string[];
  /** melhor cupom ativo (para o selo da linha/card) */
  topCoupon: { discountType: string; discountValue: number } | null;
};

/** Cupom válido agora (o limite de usos é checado em memória com couponHasUses) */
export function activeCouponWhere(now = new Date()): Prisma.CouponWhereInput {
  return {
    active: true,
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
    createdAt: true,
    category: { select: { slug: true, name: true, color: true, icon: true } },
    pickupAvailable: true,
    _count: { select: { coupons: { where: activeCouponWhere(now) } } },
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
  const state = openState(row.openingHours, now);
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
    couponCount: row._count.coupons,
    pickupAvailable: row.pickupAvailable,
    tags: splitTags(row.tags),
    topCoupon: row.coupons ? bestCoupon(row.coupons.filter(couponHasUses)) : null,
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
    store: await visibleStoreWhere(),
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

export const getCategories = cache((): Promise<CategoryWithCount[]> => memo("categories", loadCategories));

async function loadCategories(): Promise<CategoryWithCount[]> {
  const visible = await visibleStoreWhere();
  const cats = await db.category.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true, color: true, icon: true, _count: { select: { stores: { where: visible } } } },
  });
  return cats.map(({ _count, ...c }) => ({ ...c, count: _count.stores }));
}

/* ---------------------------------- lojas ---------------------------------- */

/**
 * Todas as lojas visíveis em formato de card (o volume de uma cidade é pequeno).
 * Sem filtro, vem do cache curto em memória: não altere o array nem os objetos devolvidos.
 */
export const getAllStoreCards = cache(
  (where?: Prisma.StoreWhereInput): Promise<StoreCardData[]> =>
    where ? loadStoreCards(where) : memo("store-cards", () => loadStoreCards()),
);

async function loadStoreCards(where?: Prisma.StoreWhereInput): Promise<StoreCardData[]> {
  const now = new Date();
  const visible = await visibleStoreWhere();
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
  const dealsP = getDailyDeals(14);
  // o "Top 10" não repete o que já aparece em "Ofertas do dia"
  const topP = dealsP.then((d) => getTopProducts(10, new Set(d.map((x) => x.id))));
  const [slides, featured, categories, stores, coupons, deals, top] = await Promise.all([
    getHeroSlides(),
    getFeaturedStores(),
    getCategories(),
    getAllStoreCards(),
    getActiveCoupons(12),
    dealsP,
    topP,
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
    deals,
    top,
    /** todas as lojas visíveis, já ordenadas por qualidade (lista principal) */
    stores: byQuality,
    categories: categories.filter((c) => c.count > 0),
    coupons,
    counts: { stores: stores.length, open: openNow.length, delivery: delivery.length, coupons: coupons.length },
    openNow: openNow.slice(0, 12),
    topRated: topRated.slice(0, 12),
    newest: newest.slice(0, 12),
    delivery: delivery.slice(0, 12),
  };
}

/* ------------------------------ ofertas do dia ----------------------------- */

export type DealData = {
  id: string;
  name: string;
  section: string;
  tags: string;
  imageUrl: string | null;
  price: number;
  promoPrice: number;
  offPct: number;
  store: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    open: boolean;
    deliveryAvailable: boolean;
    deliveryFee: number | null;
    deliveryTimeMin: number | null;
    deliveryTimeMax: number | null;
    category: CategoryLite;
  };
};

const tileSelect = {
  id: true,
  name: true,
  section: true,
  tags: true,
  imageUrl: true,
  price: true,
  promoPrice: true,
  store: {
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      brandColor: true,
      openingHours: true,
      deliveryAvailable: true,
      deliveryFee: true,
      deliveryTimeMin: true,
      deliveryTimeMax: true,
      category: { select: { slug: true, name: true, color: true, icon: true } },
    },
  },
} satisfies Prisma.ProductSelect;
type TileRow = Prisma.ProductGetPayload<{ select: typeof tileSelect }>;

/** Produto para cartões (ofertas, Top 10): preço promocional só quando é menor que o cheio */
export type ProductTileData = Omit<DealData, "promoPrice"> & { promoPrice: number | null };

function toTile(r: TileRow, now: Date): ProductTileData {
  const promo = r.promoPrice != null && r.promoPrice < r.price && r.price > 0 ? r.promoPrice : null;
  return {
    id: r.id,
    name: r.name,
    section: r.section,
    tags: r.tags,
    imageUrl: r.imageUrl,
    price: r.price,
    promoPrice: promo,
    offPct: promo != null ? Math.round((1 - promo / r.price) * 100) : 0,
    store: {
      id: r.store.id,
      slug: r.store.slug,
      name: r.store.name,
      logoUrl: r.store.logoUrl,
      brandColor: r.store.brandColor,
      open: openState(r.store.openingHours, now).open,
      deliveryAvailable: r.store.deliveryAvailable,
      deliveryFee: r.store.deliveryFee,
      deliveryTimeMin: r.store.deliveryTimeMin,
      deliveryTimeMax: r.store.deliveryTimeMax,
      category: r.store.category,
    },
  };
}

/** Limita a N produtos por loja, mantendo a ordem */
function capPerStore<T extends { store: { id: string } }>(list: T[], max: number, take: number): T[] {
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
  const visible = await visibleStoreWhere();
  const rows = await db.product.findMany({
    // remédio de receita não entra em oferta, ranking ou banner (Anvisa)
    where: { available: true, requiresPrescription: false, promoPrice: { not: null }, store: visible },
    select: tileSelect,
    take: 200,
  });
  const deals = rows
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
  const visible = await visibleStoreWhere();
  const groups = await db.storeEvent.groupBy({
    by: ["refId"],
    where: { type: "PRODUCT_ORDER", createdAt: { gte: since }, refId: { not: null } },
    _count: { _all: true },
    orderBy: { _count: { refId: "desc" } },
    take: 60,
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
  const ranked = orderedRows
    .map((r) => ({ ...toTile(r, now), orders: orders.get(r.id) ?? 0 }))
    .sort((a, b) => b.orders - a.orders || Number(b.store.open) - Number(a.store.open));
  const seen = new Set(ranked.map((r) => r.id));
  const fill = fillRows
    .filter((r) => !seen.has(r.id) && !exclude.has(r.id))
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

export type CouponCardData = {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrder: number | null;
  endsAt: Date | null;
  store: { id: string; slug: string; name: string; logoUrl: string | null; brandColor: string; category: CategoryLite };
};

export async function getActiveCoupons(take = 200, categorySlug?: string): Promise<CouponCardData[]> {
  const now = new Date();
  const visible = await visibleStoreWhere();
  const rows = await db.coupon.findMany({
    where: {
      ...activeCouponWhere(now),
      store: categorySlug ? { AND: [visible, { category: { slug: categorySlug } }] } : visible,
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
          category: { select: { slug: true, name: true, color: true, icon: true } },
        },
      },
    },
  });
  return rows
    .filter(couponHasUses)
    .slice(0, take)
    .map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      minOrder: c.minOrder,
      endsAt: c.endsAt,
      store: c.store,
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
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { user: { select: { id: true, name: true } } },
      },
    },
  });
  if (!store) return null;
  return { ...store, coupons: store.coupons.filter(couponHasUses) };
});

export type StorePageData = NonNullable<Awaited<ReturnType<typeof getStorePage>>>;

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

const VISIT_MS = 30 * 60_000;
const g = globalThis as unknown as { __rsViews?: Map<string, number> };
const views = (g.__rsViews ??= new Map());

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse/i;

/**
 * Registra VIEW de forma idempotente por "visita" (mesmo visitante + loja em 30 min).
 * Ignora prefetch do roteador e robôs. Chame com os cabeçalhos lidos no render.
 */
export async function recordStoreView(
  storeId: string,
  source: EventSource,
  h: { ip: string; ua: string; prefetch: boolean; visitor?: string | null },
) {
  if (h.prefetch || !h.ua || BOT_UA.test(h.ua)) return;
  const key = `${h.visitor || `${h.ip}|${h.ua}`}|${storeId}`;
  const now = Date.now();
  const last = views.get(key);
  if (last && now - last < VISIT_MS) return;
  views.set(key, now);
  if (views.size > 20_000) {
    for (const [k, t] of views) if (now - t > VISIT_MS) views.delete(k);
  }
  await trackEvent(storeId, "VIEW", source);
}
