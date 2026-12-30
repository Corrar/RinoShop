import "server-only";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { acceptingNow } from "@/lib/order-pause";
import { acceptsQuotes } from "@/lib/quote";
import { countNewQuotes } from "@/lib/quotes";
import { storeKindOf } from "@/lib/verticals";

/** Orçamentos da loja para o contador do menu e o aviso sonoro (menu, abas e /api/painel/pedidos contam igual) */
export type QuoteDesk = {
  /** esperando a resposta da loja */
  newQuotes: number;
  /** o mais novo deles: é por ele que o painel sabe se já tocou */
  newestQuote: { id: string; createdAt: string } | null;
  /** muda com qualquer orçamento novo, respondido, decidido ou apagado */
  quotesVersion: string;
};

export async function getQuotesVersion(storeId: string): Promise<string> {
  const a = await db.quote.aggregate({ where: { storeId }, _max: { updatedAt: true }, _count: { _all: true } });
  return `${a._max.updatedAt?.getTime() ?? 0}-${a._count._all}`;
}

export async function getQuoteDesk(storeId: string, version?: string): Promise<QuoteDesk> {
  // a versão vem antes: orçamento que chegar entre as consultas muda a próxima versão, em vez de passar batido
  const quotesVersion = version ?? (await getQuotesVersion(storeId));
  const [newQuotes, newest] = await Promise.all([
    countNewQuotes(storeId),
    db.quote.findFirst({ where: { storeId, status: "NEW" }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } }),
  ]);
  return { newQuotes, newestQuote: newest && { id: newest.id, createdAt: newest.createdAt.toISOString() }, quotesVersion };
}

/** Por que "Pedir orçamento" não aparece na página da loja */
export type QuoteButtonOff = "health" | "onRequest" | "vehicles" | "products" | "fixedPrices" | "paused";

type OfferStore = {
  id: string;
  name: string;
  trade: string | null;
  categoryOther: string | null;
  offersServices: boolean;
  serviceKind: string | null;
  extraCategoryId: string | null;
  catalogOnRequest: boolean;
  sellsVehicles: boolean;
  acceptingOrders: boolean;
  pausedUntil: Date | null;
  category: { slug: string };
};

/** null = o botão aparece. A regra é a de acceptsQuotes, a mesma da página da loja e do envio; aqui só se descobre o motivo */
export async function quoteButtonOff(store: OfferStore): Promise<QuoteButtonOff | null> {
  const [extra, items, total] = await Promise.all([
    store.extraCategoryId ? db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null,
    db.product.findMany({ where: { storeId: store.id, available: true }, distinct: ["priceType"], select: { priceType: true } }),
    db.product.count({ where: { storeId: store.id } }),
  ]);
  const s = {
    kind: storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }),
    categorySlug: store.category.slug,
    extraCategorySlug: extra?.slug ?? null,
    serviceKind: store.serviceKind,
    trade: store.trade,
    name: store.name,
    categoryOther: store.categoryOther,
    catalogOnRequest: store.catalogOnRequest,
    sellsVehicles: store.sellsVehicles,
    priceTypes: items.map((p) => p.priceType),
    hasProducts: total > 0,
  };
  if (acceptsQuotes(s)) return acceptingNow(store) ? null : "paused";
  if (discreetStore({ ...store, extraCategory: extra })) return "health";
  if (s.catalogOnRequest) return "onRequest";
  if (!s.priceTypes.length) return s.sellsVehicles ? "vehicles" : "products";
  return s.kind === "service" ? "fixedPrices" : "products";
}
