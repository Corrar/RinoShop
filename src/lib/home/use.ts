import "server-only";
import { isCourseWhere } from "@/lib/courses-server";
import { hasCustomers } from "@/lib/client-card";
import { db } from "@/lib/db";
import type { HomeUse } from "@/lib/home-kit";
import { acceptsQuotes } from "@/lib/quote";
import type { KitStore, TradeKit } from "@/lib/trade-kits";
import { SWEETS_TRADE } from "@/lib/trade-packs";
import { normalize } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";

/** quem vive de encomenda diz no nome: doce, salgado, caneca personalizada, lembrancinha */
const MADE_TO_ORDER = /\b(confeit\w*|bolos?|doces?|docinhos|salgad\w*|encomendas?|personalizad[oa]s?|lembranc\w*)\b/;

type UseStore = Parameters<typeof hasCustomers>[0] & Pick<KitStore, "trade" | "categoryOther"> & { id: string; name: string; serviceKind: string | null; offersServices: boolean; catalogOnRequest: boolean; sellsVehicles: boolean; category: { slug: string } };

/** O que a loja usa de verdade, em contas baratas. Ficha, roupa e garagem já dizem tudo no kit: não consulta o banco */
export async function homeUse(store: UseStore, kit: TradeKit, { timed, discreet }: { timed: boolean; discreet: boolean }): Promise<HomeUse> {
  if (kit.tabs.includes("clients") || kit.id === "fashion" || kit.id === "garage") return { timed, quotes: false, takesQuotes: false, classes: false, preorder: false, empty: false };
  const onSale = { storeId: store.id, available: true };
  const [all, made, course, quote] = await Promise.all([
    db.product.groupBy({ by: ["available", "priceType"], where: { storeId: store.id }, _count: { _all: true } }),
    db.product.count({ where: { ...onSale, leadTimeDays: { not: null } } }),
    db.product.findFirst({ where: { ...onSale, ...isCourseWhere }, select: { id: true } }),
    // saúde e farmácia não recebem orçamento
    discreet ? null : db.quote.findFirst({ where: { storeId: store.id }, select: { id: true } }),
  ]);
  const byPrice = all.filter((p) => p.available);
  const total = byPrice.reduce((n, p) => n + p._count._all, 0);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  // `discreet` já conta a segunda categoria
  const takesQuotes = !discreet && acceptsQuotes({ ...store, kind, categorySlug: store.category.slug, extraCategorySlug: null, priceTypes: byPrice.map((p) => p.priceType), hasProducts: all.length > 0 });
  return {
    timed,
    quotes: quote !== null || (takesQuotes && byPrice.some((p) => p.priceType === "QUOTE")),
    takesQuotes,
    customers: hasCustomers(store),
    classes: course !== null,
    // padaria com um bolo por encomenda continua cozinha
    // a confeitaria do cadastro já começa pela encomenda, antes do primeiro item
    preorder: (total === 0 && store.trade === SWEETS_TRADE) || (made > 0 && (made * 2 >= total || store.trade === SWEETS_TRADE || MADE_TO_ORDER.test(normalize(`${store.name} ${store.categoryOther ?? ""}`)))),
    empty: total === 0,
  };
}
