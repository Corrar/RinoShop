import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { printStore } from "@/lib/printer/store";
import { TeamHeader } from "@/components/equipe/team-header";
import { storeArea } from "@/lib/verticals";
import { TeamTabs } from "@/components/equipe/team-tabs";
import { OrderAlert } from "@/components/painel/order-alert";
import { QuotesBoard } from "@/components/painel/quotes-board";
import { requireUser } from "@/lib/auth";
import { countNewOrders } from "@/lib/orders";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { getQuoteDesk, quoteButtonOff } from "@/lib/queries/quote-desk";
import { getStoreQuotes } from "@/lib/quotes";
import { siteUrl } from "@/lib/site";
import { memberOf } from "@/lib/staff";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Orçamentos" };

/** Atendente responde os pedidos de orçamento. Apagar continua só com o dono. */
export default async function TeamQuotesPage({ params, searchParams }: PageProps<"/equipe/[slug]/orcamentos">) {
  const { slug } = await params;
  const { orcamento } = await searchParams;
  const openId = typeof orcamento === "string" ? orcamento.slice(0, 40) : null;
  // o aviso no celular abre direto no orçamento: entrar na conta não pode perder qual era
  const user = await requireUser(undefined, `/equipe/${slug}/orcamentos${openId ? `?orcamento=${encodeURIComponent(openId)}` : ""}`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const { store } = m;
  // a versão antes da lista: o que chegar no meio aparece na próxima consulta do aviso
  const [desk, enrollments] = await Promise.all([getQuoteDesk(store.id), getEnrollmentDesk(store.id)]);
  const [quotes, newCount, enrollTab] = await Promise.all([getStoreQuotes(store.id), countNewOrders(store.id), enrollmentTab(store.id)]);
  const buttonOff = quotes.length ? null : await quoteButtonOff(store);
  return (
    <>
      <OrderAlert initialCount={newCount} slug={store.slug} lastNumber={store.orderSeq} quotes={desk} enrollments={enrollments} team={store.slug} />
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <AutoPrint slug={store.slug} {...printStore(store)} team={store.slug} />
      <TeamTabs slug={store.slug} active="orcamentos" newCount={newCount} newQuotes={desk.newQuotes} enrollments={enrollTab} area={storeArea(store)} />
      <QuotesBoard
        quotes={quotes}
        slug={store.slug}
        storeName={store.name}
        origin={siteUrl()}
        tz={storeZone(store.state)}
        renderedAt={new Date().getTime()}
        buttonOff={buttonOff}
        openId={openId}
      />
    </>
  );
}
