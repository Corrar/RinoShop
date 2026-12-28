import type { Metadata } from "next";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { QuotesBoard } from "@/components/painel/quotes-board";
import { requireMerchant } from "@/lib/auth";
import { countNewOrders } from "@/lib/orders";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { quoteButtonOff } from "@/lib/queries/quote-desk";
import { getStoreQuotes } from "@/lib/quotes";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Orçamentos" };

export default async function PainelOrcamentosPage({ searchParams }: PageProps<"/painel/pedidos/orcamentos">) {
  const { store } = await requireMerchant();
  // o aviso de orçamento novo abre direto nele (?orcamento=<id>)
  const { orcamento } = await searchParams;
  const [quotes, newCount, enrollments] = await Promise.all([getStoreQuotes(store.id), countNewOrders(store.id), enrollmentTab(store.id)]);
  const buttonOff = quotes.length ? null : await quoteButtonOff(store);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <OrdersHeader active="orcamentos" newCount={newCount} newQuotes={quotes.filter((q) => q.status === "NEW").length} enrollments={enrollments} />
      <QuotesBoard
        quotes={quotes}
        slug={store.slug}
        storeName={store.name}
        origin={siteUrl()}
        tz={storeZone(store.state)}
        renderedAt={new Date().getTime()}
        buttonOff={buttonOff}
        openId={typeof orcamento === "string" ? orcamento.slice(0, 40) : null}
        canDelete
      />
    </div>
  );
}
