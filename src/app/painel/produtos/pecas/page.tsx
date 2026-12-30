import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewPieces } from "@/components/painel/pecas/new-pieces";
import { PieceHead } from "@/components/painel/pieces/head";
import { isAndroidApp } from "@/lib/app-mode-server";
import { storeCanUseAi } from "@/lib/ai-budget-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { loadUsual } from "@/lib/piece-agent/usual-server";
import { productLimitMessage } from "@/lib/plan-rules";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { publicStoreHref } from "@/lib/store-live";
import { isFashion } from "@/lib/variants";

export const metadata: Metadata = { title: "Novas peças" };

export default async function NovasPecasPage() {
  const { store } = await requireMerchant();
  if (!isFashion(store)) redirect("/painel/produtos");
  const [limits, products, inApp, usual] = await Promise.all([
    getStoreLimits(store.id),
    db.product.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { section: true } }),
    isAndroidApp(),
    loadUsual(store.id),
  ]);
  const max = limits.maxProducts;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PieceHead title="Novas peças" />
      <NewPieces
        storeSlug={store.slug}
        categorySlug={store.category.slug}
        sections={[...new Set(products.flatMap((p) => p.section?.trim() || []))]}
        usual={usual}
        href={publicStoreHref(store)}
        status={store.status}
        room={max == null ? null : Math.max(0, max - products.length)}
        full={productLimitMessage(max, inApp)}
        planHref={inApp ? null : "/painel/plano"}
        reads={productPhotoEnabled() && storeCanUseAi(store.status)}
      />
    </div>
  );
}
