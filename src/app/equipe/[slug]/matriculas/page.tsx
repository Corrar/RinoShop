import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TeamHeader } from "@/components/equipe/team-header";
import { storeArea } from "@/lib/verticals";
import { TeamTabs } from "@/components/equipe/team-tabs";
import { EnrollmentsBoard } from "@/components/painel/enrollments/board";
import { OrderAlert } from "@/components/painel/order-alert";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { requireUser } from "@/lib/auth";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { countNewOrders } from "@/lib/orders";
import { printStore } from "@/lib/printer/store";
import { enrollmentBoard } from "@/lib/queries/enrollment-board";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { siteUrl } from "@/lib/site";
import { memberOf } from "@/lib/staff";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Matrículas" };

/** Atendente responde matrículas e marca as aulas. Apagar continua só com o dono. */
export default async function TeamEnrollmentsPage({ params, searchParams }: PageProps<"/equipe/[slug]/matriculas">) {
  const { slug } = await params;
  const { matricula } = await searchParams;
  const openId = typeof matricula === "string" ? matricula.slice(0, 40) : null;
  // o aviso no celular abre direto na matrícula: entrar na conta não pode perder qual era
  const user = await requireUser(undefined, `/equipe/${slug}/matriculas${openId ? `?matricula=${encodeURIComponent(openId)}` : ""}`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const { store } = m;
  const tz = storeZone(store.state);
  // a versão antes da lista: o que chegar no meio aparece na próxima consulta do aviso
  const [quotes, desk] = await Promise.all([getQuoteDesk(store.id), getEnrollmentDesk(store.id)]);
  const [board, newCount] = await Promise.all([enrollmentBoard(store.id, tz), countNewOrders(store.id)]);
  return (
    <>
      <OrderAlert initialCount={newCount} slug={store.slug} lastNumber={store.orderSeq} quotes={quotes} enrollments={desk} team={store.slug} />
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <AutoPrint slug={store.slug} {...printStore(store)} team={store.slug} />
      <TeamTabs slug={store.slug} active="matriculas" newCount={newCount} newQuotes={quotes.newQuotes} enrollments={desk.newEnrollments} area={storeArea(store)} />
      <EnrollmentsBoard {...board} hasCourse={null} slug={store.slug} storeName={store.name} origin={siteUrl()} tz={tz} renderedAt={new Date().getTime()} openId={openId} />
    </>
  );
}
