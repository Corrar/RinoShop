import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AddonsBoard } from "@/components/painel/addons/board";
import { ConvertAddons } from "@/components/painel/addons/convert";
import { NOT_ADDONS_COOKIE } from "@/lib/addon-convert";
import { addonExamples } from "@/lib/addon-examples";
import { storeConvert } from "@/lib/addon-import-server";
import { addonBoard } from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";
import { servicePack, storeExamples } from "@/lib/trade-fill";
import { cleanServiceKind, defaultServiceKind } from "@/lib/service-kinds";
import { isAxisLike } from "@/lib/variants";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";

export const metadata: Metadata = { title: "Adicionais" };

export default async function AdicionaisPage() {
  const { store } = await requireMerchant();
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const [board, { suspects, items }, jar] = await Promise.all([addonBoard(store.id), storeConvert(store.id, kind, store.category), cookies()]);
  const about = { kind, categorySlug: store.category.slug, serviceKind: cleanServiceKind(store.serviceKind) ?? defaultServiceKind(store.category.slug) };
  const pack = servicePack({ ...store, categorySlug: store.category.slug });
  return (
    <AddonsBoard
      notice={<ConvertAddons storeId={store.id} suspects={suspects} items={items} dismissed={suspects != null && jar.get(NOT_ADDONS_COOKIE)?.value === suspects.key} place="adicionais" />}
      place={itemsTitle(kind)}
      groups={board.groups}
      products={board.products.map((p, i) => ({ ...p, sortOrder: i, emoji: productEmoji(p, store.category) }))}
      repeats={kind === "fashion" ? board.repeats.filter((r) => !isAxisLike(r)) : board.repeats}
      examples={addonExamples(about, pack)}
      withMinutes={kind === "service"}
      sampleItem={board.products[0]?.name ?? storeExamples(about, pack).name}
    />
  );
}
