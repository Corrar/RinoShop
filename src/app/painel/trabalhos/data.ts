import "server-only";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { isHealthStore, type PortfolioKind } from "@/lib/portfolio";
import { storeServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";
import type { PortfolioFormItem } from "@/components/painel/portfolio-form";

/** Loja do lojista + o que as telas de trabalhos precisam (saúde, serviço, produtos para ligar) */
export async function portfolioContext() {
  const { store } = await requireMerchant();
  const [extra, products] = await Promise.all([
    store.extraCategoryId ? db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null,
    db.product.findMany({ where: { storeId: store.id }, orderBy: [{ section: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const isService = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  return {
    store,
    products,
    health: isHealthStore({ serviceKind: store.serviceKind, categorySlug: store.category.slug, extraCategorySlug: extra?.slug ?? null }),
    isService,
    serviceKind: isService ? storeServiceKind({ ...store, categorySlug: store.category.slug }) : null,
  };
}

export function toFormItem(r: { id: string; kind: string; title: string; details: string; description: string; images: unknown; productId: string | null }): PortfolioFormItem {
  return {
    id: r.id,
    kind: (r.kind === "BEFORE_AFTER" ? "BEFORE_AFTER" : "GALLERY") as PortfolioKind,
    title: r.title,
    details: r.details,
    description: r.description,
    images: Array.isArray(r.images) ? r.images.filter((u): u is string => typeof u === "string") : [],
    productId: r.productId,
  };
}
