import "server-only";
import type { Prisma } from "@prisma/client";
import { currentCity, listingStoreWhere } from "@/lib/city";
import { db } from "@/lib/db";
import { inDeal, parseDeal, type Deal } from "@/lib/deal";
import { dealEnds, dealsOfToday } from "@/lib/deal-today";
import { openState } from "@/lib/hours";
import { acceptingNow } from "@/lib/order-pause";
import { memo } from "@/lib/public-cache";
import type { ServedCity } from "@/lib/served-cities";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf, type StoreKind } from "@/lib/verticals";
import { bagWhere } from "./app-orders";

/** O que ainda dá para comprar na loja: promoção de uma seção que acabou ou sumiu não aparece (nem na página da loja) */
const bagItems = { products: { where: { available: true, ...bagWhere }, select: { id: true, section: true, priceType: true, measure: true } } } satisfies Prisma.StoreSelect;

export const dealSelect = {
  id: true,
  title: true,
  description: true,
  imageUrl: true,
  days: true,
  startDay: true,
  endDay: true,
  from: true,
  to: true,
  sections: true,
  productIds: true,
  minQty: true,
  each: true,
  discountType: true,
  discountValue: true,
  payQty: true,
  minTotal: true,
  store: { select: bagItems },
} satisfies Prisma.StoreDealSelect;

/** Loja que cobra entrega de alguém: na que não entrega, já entrega grátis ou combina a taxa, "entrega grátis" não desconta nada */
export const chargesDelivery = {
  deliveryAvailable: true,
  OR: [{ deliveryZonesOnly: false, deliveryFee: { gt: 0 } }, { NOT: { deliveryZones: { equals: [] } } }],
} satisfies Prisma.StoreWhereInput;

/** Promoção ligada que ainda pode descontar alguma coisa na loja dela */
export const usefulDeal = { active: true, OR: [{ discountType: { not: "DELIVERY" } }, { store: chargesDelivery }] } satisfies Prisma.StoreDealWhereInput;

/** Promoção ligada, em loja com algo para pôr na sacola (a mesma regra de activeCouponWhere). O dia é conferido na leitura */
export const activeDealWhere = { ...usefulDeal, store: { products: { some: { available: true, ...bagWhere } } } } satisfies Prisma.StoreDealWhereInput;

type DealRow = Prisma.StoreDealGetPayload<{ select: typeof dealSelect }>;
export const usableDeals = (rows: readonly DealRow[]): Deal[] =>
  rows.flatMap(({ store, ...r }) => {
    const deal = parseDeal(r);
    return store.products.some((p) => inDeal(deal, { productId: p.id, section: p.section, priceType: p.priceType, measure: p.measure })) ? [deal] : [];
  });

export type TodayDeal = {
  deal: Deal;
  /** já vale agora; false = começa mais tarde, ainda hoje */
  live: boolean;
  /** vale agora e acaba hoje: a hora ("22:00") */
  ends: string | null;
  store: { id: string; slug: string; name: string; logoUrl: string | null; brandColor: string; open: boolean; openLabel: string; kind: StoreKind; categorySlugs: string[] };
};

/** As promoções ligadas das lojas da cidade, guardadas por alguns segundos; quais valem hoje é decidido a cada leitura */
const cityDeals = (city: ServedCity) =>
  memo(`city-deals:${city.slug}`, async () => {
    const rows = await db.storeDeal.findMany({
      where: { AND: [activeDealWhere, { store: await listingStoreWhere(city) }] },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        ...dealSelect,
        store: {
          select: {
            ...bagItems,
            id: true,
            slug: true,
            name: true,
            logoUrl: true,
            brandColor: true,
            state: true,
            offersServices: true,
            openingHours: true,
            acceptingOrders: true,
            pausedUntil: true,
            category: { select: { slug: true } },
            extraCategory: { select: { slug: true } },
          },
        },
      },
    });
    return rows.flatMap((r) => {
      const { products: _items, ...store } = r.store;
      void _items;
      return usableDeals([r]).map((deal) => ({ deal, store }));
    });
  });

/** Promoções que valem hoje na cidade, no relógio de cada loja: lojas abertas primeiro */
export async function getDealsToday(where?: ServedCity, now = new Date()): Promise<TodayDeal[]> {
  const rows = await cityDeals(where ?? (await currentCity()));
  const hits = rows.flatMap(({ deal, store }): TodayDeal[] => {
    if (!acceptingNow(store, now)) return [];
    const tz = storeZone(store.state);
    const [hit] = dealsOfToday([deal], { openingHours: store.openingHours, tz }, now);
    if (!hit) return [];
    const { open, label } = openState(store.openingHours, now, tz);
    const { id, slug, name, logoUrl, brandColor, category, extraCategory, offersServices } = store;
    const kind = storeKindOf({ categorySlug: category.slug, offersServices });
    return [{ ...hit, ends: hit.live ? dealEnds(deal, now, tz) : null, store: { id, slug, name, logoUrl, brandColor, open, openLabel: label, kind, categorySlugs: [category.slug, ...(extraCategory ? [extraCategory.slug] : [])] } }];
  });
  // entre as abertas, a que já vale; entre essas, a que tem arte
  return hits.sort((a, b) => Number(b.store.open) - Number(a.store.open) || Number(b.live) - Number(a.live) || Number(Boolean(b.deal.imageUrl)) - Number(Boolean(a.deal.imageUrl)));
}

/** Há promoção valendo hoje na cidade? Roda em toda página pública (o ponto do sino): se falhar, só não acende */
export const hasDealsToday = (city: ServedCity): Promise<boolean> => getDealsToday(city).then((l) => l.length > 0, () => false);
