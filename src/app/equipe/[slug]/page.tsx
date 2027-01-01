import { storeZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireDayDesk } from "@/lib/courier/gate";
import { deskCash } from "@/lib/courier/rides";
import { deskDays, doorView } from "@/lib/courier/queries-store";
import { getBoardOrder, getOrderBoard } from "@/lib/orders";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { storeBoardWords } from "@/lib/queries/order-area";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { acceptingNow } from "@/lib/order-pause";
import { pushPublicKey } from "@/lib/push";
import { courierDeliveries, listCouriers, memberOf } from "@/lib/staff";
import { printStore } from "@/lib/printer/store";
import { OpenNotice, openNotice } from "@/components/painel/board-open";
import { OrderBoard } from "@/components/painel/order-board";
import { visitWordOf } from "@/lib/visit-word";
import { DoorCheck } from "@/components/painel/courier/door-check";
import { CashDesk } from "@/components/painel/courier/cash-desk";
import { DoorStrip } from "@/components/painel/courier/door-strip";
import { DeliveryList } from "@/components/equipe/delivery-list";
import { LeaveButton } from "@/components/equipe/leave-button";
import { OpenRiderApp } from "@/components/motoboy-app/shell/open-app-link";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { TeamHeader } from "@/components/equipe/team-header";
import { storeArea } from "@/lib/verticals";
import { TeamTabs } from "@/components/equipe/team-tabs";

export const metadata: Metadata = { title: "Pedidos" };

/** Atendente: o quadro de pedidos da loja. Entregador: só as entregas dele. */
export default async function TeamStorePage(props: PageProps<"/equipe/[slug]">) {
  const { slug } = await props.params;
  const { pedido, porta } = await props.searchParams;
  const openId = typeof pedido === "string" ? pedido.slice(0, 40) : null;
  // o aviso no celular abre direto no pedido: entrar na conta não pode perder qual era
  const user = await requireUser(undefined, `/equipe/${slug}${openId ? `?pedido=${encodeURIComponent(openId)}` : ""}`);
  const m = await memberOf(user.id, slug);
  if (!m) redirect("/equipe");
  const { store } = m;
  const city = `${store.city} - ${store.state}`;
  const tz = storeZone(store.state);

  if (m.role === "COURIER") {
    const [list, pushKey] = await Promise.all([courierDeliveries(m.id, store.id), pushPublicKey()]);
    return (
      <div className="mx-auto max-w-[560px]">
        <TeamHeader store={store} subtitle={`${m.name} · Entregador`} />
        <OpenRiderApp className="mb-5" />
        <DeliveryList slug={store.slug} {...list} storeCity={city} storePhone={store.whatsapp || store.phone} pushKey={pushKey}
          // só estes campos: o que vai para o componente do navegador fica no HTML
          store={{ name: store.name, logoUrl: store.logoUrl, brandColor: store.brandColor, address: store.address, neighborhood: store.neighborhood }}
        />
        <LeaveButton slug={store.slug} />
      </div>
    );
  }

  // conferir na porta: o atendente faz o mesmo que o dono, sem ver valor, contrato, CPF ou Pix
  if (typeof porta === "string") {
    const { day } = await requireDayDesk(porta.slice(0, 40), `/equipe/${slug}`);
    if (day.deal.store?.id !== store.id) notFound();
    return (
      <div className="mx-auto grid max-w-[520px] grid-cols-[minmax(0,1fr)] gap-4">
        <TeamHeader store={store} subtitle="Conferir na porta" />
        <DoorCheck door={await doorView(day.id, new Date())} back={`/equipe/${store.slug}`} />
      </div>
    );
  }

  const now = new Date();
  const [orders, pushKey, couriers, quotes, desk, enrollments, enrollTab, cash, words] = await Promise.all([
    getOrderBoard(store.id), pushPublicKey(), listCouriers(store.id, now), getQuoteDesk(store.id), deskDays(store.id, now), getEnrollmentDesk(store.id), enrollmentTab(store.id), deskCash(store.id, now), storeBoardWords(store),
  ]);
  const openInList = !openId || orders.some((o) => o.id === openId);
  const found = openInList ? null : await getBoardOrder(store.id, openId);
  const notice = openNotice({ inList: openInList, found });
  const print = printStore(store);
  return (
    <>
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <TeamTabs slug={store.slug} active="pedidos" newCount={orders.filter((o) => o.status === "NEW").length} newQuotes={quotes.newQuotes} enrollments={enrollTab} area={storeArea(store)} />
      <AutoPrint slug={store.slug} {...print} team={store.slug} />
      <DoorStrip days={desk} slug={store.slug} className="mb-5" />
      <CashDesk people={cash} className="mb-5" />
      {notice && (
        <div className="mb-5">
          <OpenNotice kind={notice} number={found?.number ?? null} history={false} />
        </div>
      )}
      <OrderBoard
        words={words}
        visitWord={visitWordOf({ ...store, categorySlug: store.category.slug })[0]}
        team={store.slug}
        slug={store.slug}
        initial={orders}
        tz={tz}
        acceptingOrders={acceptingNow(store)}
        pausedUntil={acceptingNow(store) ? null : (store.pausedUntil?.toISOString() ?? null)}
        storeCity={city}
        {...print}
        storeOpen={store.status === "ACTIVE"}
        pushKey={pushKey}
        renderedAt={now.getTime()}
        openId={openId}
        couriers={couriers}
        quotes={quotes}
        enrollments={enrollments}
        doors={desk.filter((d) => d.arrived && !d.ok).length}
      />
      <LeaveButton slug={store.slug} />
    </>
  );
}
