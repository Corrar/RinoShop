import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { visibleStoreWhere } from "@/lib/billing";
import { openState } from "@/lib/hours";
import { EVENT_SOURCES, type AdType, type EventSource } from "@/lib/constants";
import { trackEvent } from "@/lib/analytics";

/* ==========================================================================
   Consultas do app público (consumidor). Tudo aqui respeita visibleStoreWhere().
   ========================================================================== */

const DAY = 86_400_000;
/** Lojas criadas há menos de N dias recebem o selo "Novo" */
export const NEW_STORE_DAYS = 60;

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
};

/** Cupom válido agora (o limite de usos é checado em memória com couponHasUses) */
export function activeCouponWhere(now = new Date()): Prisma.CouponWhereInput {
  return { active: true, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gte: now } }] };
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
    _count: { select: { coupons: { where: activeCouponWhere(now) } } },
  } satisfies Prisma.StoreSelect;
}

export type StoreCardRow = Prisma.StoreGetPayload<{ select: ReturnType<typeof storeCardSelect> }>;

export function toStoreCard(row: StoreCardRow, now = new Date()): StoreCardData {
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
  };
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
  store: { id: string; slug: string; name: string; logoUrl: string | null; brandColor: string; categoryName: string };
};

export async function getHeroSlides(): Promise<HeroSlide[]> {
  const now = new Date();
  const rows = await db.promotion.findMany({
    where: await activePromotionWhere("HOME_HERO", now),
    orderBy: [{ startsAt: "desc" }],
    take: 8,
    include: {
      coupon: { select: { code: true } },
      store: { select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true, category: { select: { name: true } } } },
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
    include: { store: { select: storeCardSelect(now) } },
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
  const visible = await visibleStoreWhere();
  const cats = await db.category.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true, color: true, icon: true, _count: { select: { stores: { where: visible } } } },
  });
  return cats.map(({ _count, ...c }) => ({ ...c, count: _count.stores }));
});

/* ---------------------------------- lojas ---------------------------------- */

/** Todas as lojas visíveis em formato de card (o volume de uma cidade é pequeno) */
export const getAllStoreCards = cache(async (where?: Prisma.StoreWhereInput): Promise<StoreCardData[]> => {
  const now = new Date();
  const visible = await visibleStoreWhere();
  const rows = await db.store.findMany({
    where: where ? { AND: [visible, where] } : visible,
    select: storeCardSelect(now),
    orderBy: [{ ratingAvg: "desc" }, { ratingCount: "desc" }],
    take: 500,
  });
  return rows.map((r) => toStoreCard(r, now));
});

export type StoreFilters = { open?: boolean; delivery?: boolean; coupon?: boolean; sort?: "relevancia" | "avaliacao" | "nome" };

export function applyStoreFilters<T extends StoreCardData>(stores: T[], f: StoreFilters): T[] {
  let list = stores.filter(
    (s) => (!f.open || s.open) && (!f.delivery || s.deliveryAvailable) && (!f.coupon || s.couponCount > 0),
  );
  if (f.sort === "avaliacao") {
    list = [...list].sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount);
  } else if (f.sort === "nome") {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }
  return list;
}

/** Ranking "bom para mostrar": verificada, aberta e bem avaliada sobem */
export function storeQuality(s: StoreCardData) {
  return (
    s.ratingAvg * Math.log2(2 + s.ratingCount) + (s.verified ? 1.2 : 0) + (s.open ? 1.5 : 0) + (s.couponCount ? 0.6 : 0)
  );
}

export async function getHomeData() {
  const [slides, featured, categories, stores, coupons] = await Promise.all([
    getHeroSlides(),
    getFeaturedStores(),
    getCategories(),
    getAllStoreCards(),
    getActiveCoupons(12),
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
    categories: categories.filter((c) => c.count > 0),
    coupons,
    counts: { stores: stores.length, open: openNow.length, delivery: delivery.length, coupons: coupons.length },
    openNow: openNow.slice(0, 12),
    topRated: topRated.slice(0, 12),
    newest: newest.slice(0, 12),
    delivery: delivery.slice(0, 12),
  };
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
    select: { store: { select: storeCardSelect(now) } },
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
