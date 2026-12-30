import "server-only";
import { chargeMode, chargeTrade } from "@/lib/charge-mode";
import { clientsReady } from "@/lib/clients/secret";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { isHealthStore } from "@/lib/portfolio";
import { monthWays } from "@/lib/trade-fill";
import { kitOf } from "@/lib/trade-kits";
import { packOf } from "@/lib/trade-packs";
import { storeKindOf } from "@/lib/verticals";
import { MAX_GUIDE_KNOWN } from "./limits";
import type { GuideStore } from "./types";

/** A loja desta pessoa: a mais antiga que não foi apagada, a mesma do painel */
const mine = (userId: string) => ({ where: { ownerId: userId, deletedAt: null }, orderBy: { createdAt: "asc" as const } });
export const guideStoreId = async (userId: string): Promise<string | null> => (await db.store.findFirst({ ...mine(userId), select: { id: true } }))?.id ?? null;

/** O que o assistente sabe da loja desta pessoa (a mesma loja do painel, requireMerchant); null = sem loja */
export async function guideStoreOf(userId: string): Promise<GuideStore | null> {
  const store = await db.store.findFirst({
    ...mine(userId),
    select: {
      id: true, name: true, tagline: true, description: true, tags: true, trade: true, categoryOther: true, serviceKind: true, offersServices: true, sellsVehicles: true, clientsTermsAt: true,
      category: { select: { slug: true, name: true } },
      extraCategory: { select: { slug: true } },
    },
  });
  if (!store) return null;
  const order = [{ sortOrder: "asc" }, { createdAt: "asc" }] as const;
  const [products, sections] = await Promise.all([
    db.product.findMany({ where: { storeId: store.id }, orderBy: [...order], take: MAX_GUIDE_KNOWN, select: { id: true, name: true, priceType: true, measure: true, options: true, course: true } }),
    db.product.findMany({ where: { storeId: store.id }, orderBy: [...order], distinct: ["section"], take: MAX_GUIDE_KNOWN, select: { section: true } }),
  ]);
  const about = { ...store, categorySlug: store.category.slug };
  const service = storeKindOf(about) === "service";
  return {
    // o nome da loja ajuda a achar o ramo e a profissão aqui, mas não sai daqui
    trade: chargeTrade(about),
    category: store.category.name,
    pack: packOf(about)?.id ?? null,
    service,
    discreet: discreetStore(store),
    clients: clientsReady() && kitOf(about).people !== null,
    ...(service ? { month: monthWays(about, products.some((p) => p.course != null)) } : {}),
    health: isHealthStore({ serviceKind: store.serviceKind, categorySlug: store.category.slug, extraCategorySlug: store.extraCategory?.slug ?? null }),
    sellsVehicles: store.sellsVehicles,
    existing: products.map((p) => p.name),
    existingIds: products.map((p) => p.id),
    charges: products.map(chargeMode),
    sections: sections.map((p) => p.section.trim()).filter(Boolean),
  };
}
