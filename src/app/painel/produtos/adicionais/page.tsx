import type { Metadata } from "next";
import { AddonsBoard } from "@/components/painel/addons/board";
import { addonExamples } from "@/lib/addon-examples";
import { addonBoard } from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";
import { catalogExamples } from "@/lib/catalog-examples";
import { cleanServiceKind, defaultServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";

export const metadata: Metadata = { title: "Adicionais" };

export default async function AdicionaisPage() {
  const { store } = await requireMerchant();
  const board = await addonBoard(store.id);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const about = { kind, categorySlug: store.category.slug, serviceKind: cleanServiceKind(store.serviceKind) ?? defaultServiceKind(store.category.slug) };
  return (
    <AddonsBoard
      groups={board.groups}
      products={board.products.map((p, i) => ({ ...p, sortOrder: i, emoji: productEmoji(p, store.category) }))}
      repeats={board.repeats}
      examples={addonExamples(about)}
      withMinutes={kind === "service"}
      sampleItem={board.products[0]?.name ?? catalogExamples(about).name}
    />
  );
}
