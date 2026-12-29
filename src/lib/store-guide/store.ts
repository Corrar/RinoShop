import "server-only";
import { chargeMode, chargeTrade } from "@/lib/charge-mode";
import { db } from "@/lib/db";
import { isHealthStore } from "@/lib/portfolio";
import { storeKindOf } from "@/lib/verticals";
import { MAX_GUIDE_KNOWN } from "./limits";
import type { GuideStore } from "./types";

/** O que o assistente sabe da loja desta pessoa (a mesma loja do painel, requireMerchant); null = sem loja */
export async function guideStoreOf(userId: string): Promise<GuideStore | null> {
  const store = await db.store.findFirst({
    where: { ownerId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, name: true, tagline: true, description: true, tags: true, categoryOther: true, serviceKind: true, offersServices: true, sellsVehicles: true,
      category: { select: { slug: true, name: true } },
      extraCategory: { select: { slug: true } },
    },
  });
  if (!store) return null;
  const order = [{ sortOrder: "asc" }, { createdAt: "asc" }] as const;
  const [products, sections] = await Promise.all([
    db.product.findMany({ where: { storeId: store.id }, orderBy: [...order], take: MAX_GUIDE_KNOWN, select: { id: true, name: true, priceType: true, measure: true, options: true } }),
    db.product.findMany({ where: { storeId: store.id }, orderBy: [...order], distinct: ["section"], take: MAX_GUIDE_KNOWN, select: { section: true } }),
  ]);
  const about = { ...store, categorySlug: store.category.slug };
  return {
    // o nome da loja ajuda a achar o ramo aqui, mas não sai daqui
    trade: chargeTrade(about),
    category: store.category.name,
    service: storeKindOf(about) === "service",
    health: isHealthStore({ serviceKind: store.serviceKind, categorySlug: store.category.slug, extraCategorySlug: store.extraCategory?.slug ?? null }),
    sellsVehicles: store.sellsVehicles,
    existing: products.map((p) => p.name),
    existingIds: products.map((p) => p.id),
    charges: products.map(chargeMode),
    sections: sections.map((p) => p.section.trim()).filter(Boolean),
  };
}
