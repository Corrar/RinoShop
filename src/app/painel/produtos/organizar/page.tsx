import type { Metadata } from "next";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { groupBySection } from "@/lib/menu-order";
import { productEmoji } from "@/lib/visuals";
import { MenuOrganizer } from "@/components/painel/menu-organizer";
import { saveMenuOrder } from "../actions";

export const metadata: Metadata = { title: "Organizar cardápio" };

export default async function OrganizarPage() {
  const { store } = await requireMerchant();
  const [products, limits] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, section: true, sortOrder: true, imageUrl: true, available: true, tags: true, featured: true, requiresPrescription: true },
    }),
    getStoreLimits(store.id),
  ]);
  const groups = groupBySection(products).map((g) => ({
    section: g.section,
    items: g.items.map((p) => ({
      id: p.id,
      name: p.name,
      imageUrl: p.imageUrl,
      available: p.available,
      emoji: productEmoji(p, store.category),
      featured: p.featured && !p.requiresPrescription,
      rx: p.requiresPrescription,
    })),
  }));
  // acima do limite do plano (ex.: plano rebaixado), a loja mostra só os primeiros da ordem
  const visibleLimit = limits.maxProducts != null && products.length > limits.maxProducts ? limits.maxProducts : null;
  return <MenuOrganizer initial={groups} action={saveMenuOrder} storeSlug={store.slug} visibleLimit={visibleLimit} storedOrder={products.map((p) => p.id)} inApp={await isAndroidApp()} />;
}
