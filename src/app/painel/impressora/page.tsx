import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { sampleProducts } from "@/lib/printer/sample";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf } from "@/lib/verticals";
import { PrinterSettings } from "@/components/painel/printer/printer-settings";
import { BigHeader } from "@/components/painel/surface";

export const metadata: Metadata = { title: "Impressora" };

export default async function PrinterPage() {
  const { store } = await requireMerchant();
  const products = await sampleProducts(store.id);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader eyebrow="Loja" title="Impressora" description="O pedido chega e já sai impresso, no papel que você usa. As escolhas valem para este aparelho." />
      <PrinterSettings
        slug={store.slug}
        storeName={store.name}
        service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"}
        tz={storeZone(store.state)}
        products={products}
      />
    </div>
  );
}
