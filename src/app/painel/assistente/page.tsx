import type { Metadata } from "next";
import { StoreGuide } from "@/components/painel/guide/guide";
import { requireMerchant } from "@/lib/auth";
import { chargeTrade } from "@/lib/charge-mode";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { guideAiEnabled } from "@/lib/store-guide/enabled";
import { publicStoreHref } from "@/lib/store-live";
import { storeKindOf } from "@/lib/verticals";

export const metadata: Metadata = { title: "Assistente" };

/** A loja conta o que faz e recebe a sugestão de como cadastrar ou mostrar o trabalho */
export default async function AssistentePage() {
  const { store } = await requireMerchant();
  const about = { ...store, categorySlug: store.category.slug };
  return (
    <div className="grid max-w-[860px] grid-cols-[minmax(0,1fr)] pb-8">
      <StoreGuide
        storeId={store.id}
        trade={chargeTrade(about)}
        place={{ photoReading: productPhotoEnabled(), vehicles: store.sellsVehicles, service: storeKindOf(about) === "service", onRequest: store.catalogOnRequest }}
        publicHref={publicStoreHref(store)}
        ai={guideAiEnabled()}
      />
    </div>
  );
}
