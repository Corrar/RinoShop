import type { Metadata } from "next";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { shopGroups } from "@/lib/fashion-list";
import { groupBySection } from "@/lib/menu-order";
import { publicStoreHref } from "@/lib/store-live";
import { catalogExamples } from "@/lib/catalog-examples";
import { storeServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";
import { MenuOrganizer } from "@/components/painel/menu-organizer";
import { saveMenuOrder } from "../actions";

export const metadata: Metadata = { title: "Organizar produtos" };

export default async function OrganizarPage() {
  const { store } = await requireMerchant();
  const [products, limits] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, section: true, sortOrder: true, createdAt: true, imageUrl: true, available: true, tags: true, featured: true, requiresPrescription: true },
    }),
    getStoreLimits(store.id),
  ]);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  // a loja de roupa mostra a mais nova primeiro: aqui abre igual
  const groups = (kind === "fashion" ? shopGroups(products) : groupBySection(products)).map((g) => ({
    section: g.section,
    items: g.items.map((p) => ({
      id: p.id,
      name: p.name,
      imageUrl: p.imageUrl,
      available: p.available,
      emoji: productEmoji(p, store.category, store.serviceKind),
      featured: p.featured && !p.requiresPrescription,
      rx: p.requiresPrescription,
    })),
  }));
  // acima do limite do plano (ex.: plano rebaixado), a loja mostra só os primeiros da ordem
  const visibleLimit = limits.maxProducts != null && products.length > limits.maxProducts ? limits.maxProducts : null;
  const serviceKind = storeServiceKind({ ...store, categorySlug: store.category.slug });
  const { sections } = catalogExamples({ kind, categorySlug: store.category.slug, serviceKind });
  return <MenuOrganizer initial={groups} action={saveMenuOrder} storeSlug={store.slug} publicHref={publicStoreHref(store)} visibleLimit={visibleLimit} storedOrder={products.map((p) => p.id)} inApp={await isAndroidApp()} kind={kind} sectionExamples={sections} />;
}
