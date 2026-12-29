import type { Metadata } from "next";
import { StoreGuide } from "@/components/painel/guide/guide";
import { requireMerchant } from "@/lib/auth";
import { chargeTrade } from "@/lib/charge-mode";
import { INSTAGRAM } from "@/lib/email-template";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { getSettings } from "@/lib/settings";
import { guideAiEnabled } from "@/lib/store-guide/enabled";
import { publicStoreHref } from "@/lib/store-live";
import { loadStoreReview } from "@/lib/store-review/server";
import { whatsappLink } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";

export const metadata: Metadata = { title: "Assistente" };

/** A loja conta o que faz, tira uma dúvida ou vê o que está atrapalhando o cliente de pedir */
export default async function AssistentePage() {
  const { store } = await requireMerchant();
  const [settings, review] = await Promise.all([getSettings(), loadStoreReview(store)]);
  const about = { ...store, categorySlug: store.category.slug };
  // o mesmo caminho do "Ajuda e suporte" do menu (painel/layout.tsx)
  const support = whatsappLink(settings.supportPhone, `Olá! Sou da loja ${store.name} e preciso de ajuda no painel.`) ?? `https://instagram.com/${INSTAGRAM}`;
  return (
    <div className="grid max-w-[860px] grid-cols-[minmax(0,1fr)] pb-8">
      <StoreGuide
        storeId={store.id}
        trade={chargeTrade(about)}
        place={{ photoReading: productPhotoEnabled(), vehicles: store.sellsVehicles, service: storeKindOf(about) === "service", onRequest: store.catalogOnRequest }}
        publicHref={publicStoreHref(store)}
        ai={guideAiEnabled()}
        support={support}
        review={review}
      />
    </div>
  );
}
