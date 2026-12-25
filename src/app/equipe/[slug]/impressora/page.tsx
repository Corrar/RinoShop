import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { countNewOrders } from "@/lib/orders";
import { sampleProducts } from "@/lib/printer/sample";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { memberOf } from "@/lib/staff";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf } from "@/lib/verticals";
import { OrderAlert } from "@/components/painel/order-alert";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { PrinterSettings } from "@/components/painel/printer/printer-settings";
import { TeamHeader } from "@/components/equipe/team-header";
import { TeamTabs } from "@/components/equipe/team-tabs";

export const metadata: Metadata = { title: "Impressora" };

/** Atendente liga a impressora no aparelho do balcão, sem precisar da conta do dono */
export default async function TeamPrinterPage({ params }: PageProps<"/equipe/[slug]/impressora">) {
  const { slug } = await params;
  const user = await requireUser(undefined, `/equipe/${slug}/impressora`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const { store } = m;
  const [products, newCount, quotes] = await Promise.all([sampleProducts(store.id), countNewOrders(store.id), getQuoteDesk(store.id)]);
  const service = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  return (
    <>
      <OrderAlert initialCount={newCount} slug={store.slug} lastNumber={store.orderSeq} quotes={quotes} team={store.slug} />
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <TeamTabs slug={store.slug} active={null} newCount={newCount} newQuotes={quotes.newQuotes} />
      <AutoPrint slug={store.slug} storeName={store.name} service={service} team={store.slug} />
      <PrinterSettings slug={store.slug} storeName={store.name} service={service} tz={storeZone(store.state)} products={products} team={store.slug} />
    </>
  );
}
