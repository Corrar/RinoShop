import { storeZone } from "@/lib/store-zone";
import { acceptingNow } from "@/lib/order-pause";
import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { getBoardOrder, getOrderBoard } from "@/lib/orders";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { quotesTab, storeBoardWords } from "@/lib/queries/order-area";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { printStore } from "@/lib/printer/store";
import { pushPublicKey } from "@/lib/push";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { OpenNotice, openNotice } from "@/components/painel/board-open";
import { OrderBoard } from "@/components/painel/order-board";
import { visitWordOf } from "@/lib/visit-word";
import { listCouriers } from "@/lib/staff";
import { deskCash } from "@/lib/courier/rides";
import { deskDays } from "@/lib/courier/queries-store";
import { CashDesk } from "@/components/painel/courier/cash-desk";
import { DoorStrip } from "@/components/painel/courier/door-strip";
import { storeCanHire } from "@/lib/courier/gate";
import Link from "next/link";
import { googleCalendarStatus } from "@/lib/google-calendar-sync";

export const metadata: Metadata = { title: "Pedidos" };

export default async function PainelPedidosPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { store } = await requireMerchant();
  // aviso de pedido novo abre o pedido direto (?pedido=<id>)
  const sp = await props.searchParams;
  const openId = typeof sp.pedido === "string" ? sp.pedido.slice(0, 40) : null;
  // os números do Início abrem a coluna deles (no celular o quadro mostra uma por vez)
  const startTab = (["NEW", "ACCEPTED", "READY"] as const).find((s) => s === sp.aba);
  const now = new Date();
  const tz = storeZone(store.state);
  const [orders, pushKey, gcal, couriers, quotes, hire, desk, enrollments, enrollTab, cash, quoteTab, words] = await Promise.all([
    getOrderBoard(store.id), pushPublicKey(), googleCalendarStatus(store.id), listCouriers(store.id, now), getQuoteDesk(store.id), storeCanHire(store.id, now), deskDays(store.id, now), getEnrollmentDesk(store.id), enrollmentTab(store.id), deskCash(store.id, now), quotesTab(store), storeBoardWords(store),
  ]);
  const newCount = orders.filter((o) => o.status === "NEW").length;
  // só quem já está na porta: o resto do dia fica em Motoboys
  const atDoor = desk.filter((d) => d.arrived && !d.ok);
  const openInList = !openId || orders.some((o) => o.id === openId);
  const found = openInList ? null : await getBoardOrder(store.id, openId);
  const notice = openNotice({ inList: openInList, found });
  // o relógio do cartão ("há 3 min") começa na hora do servidor: assim o HTML e a hidratação batem
  const renderedAt = now.getTime();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-6">
      <OrdersHeader active="ao-vivo" newCount={newCount} newQuotes={quoteTab} enrollments={enrollTab} />
      <DoorStrip days={atDoor} />
      {/* a âncora do dinheiro fica mesmo sem nada a acertar: fora da grade, para não abrir um vão */}
      <div className="has-[>span:only-child]:absolute">
        <CashDesk people={cash} />
      </div>
      {/* Google Agenda parou de receber: o lojista precisa saber aqui, onde ele trabalha, e não só nas configurações */}
      {gcal && (gcal.needsReconnect || gcal.failing) && (
        <p role="status" className="rounded-[18px] bg-amber/15 px-4 py-3 text-[13.5px] leading-snug text-fg">
          <b className="font-semibold text-ink">Google Agenda fora de sincronia.</b>{" "}
          {gcal.needsReconnect
            ? "O Google parou de aceitar a conexão, e os atendimentos novos não estão indo para a sua agenda."
            : "O último envio falhou. O Vitraa reenvia no próximo pedido; por enquanto, confira os atendimentos por aqui."}{" "}
          <Link href="/painel/loja?secao=servico" className="font-semibold text-ink underline underline-offset-2">
            {gcal.needsReconnect ? "Conectar de novo" : "Ver a conexão"}
          </Link>
        </p>
      )}
      {notice && <OpenNotice kind={notice} number={found?.number ?? null} history />}
      <OrderBoard
        visitWord={visitWordOf({ ...store, categorySlug: store.category.slug })[0]}
        slug={store.slug}
        initial={orders}
        tz={tz}
        acceptingOrders={acceptingNow(store)}
        pausedUntil={acceptingNow(store) ? null : (store.pausedUntil?.toISOString() ?? null)}
        storeCity={`${store.city} - ${store.state}`}
        {...printStore(store)}
        storeOpen={store.status === "ACTIVE"}
        pushKey={pushKey}
        renderedAt={renderedAt}
        openId={openId}
        startTab={startTab}
        couriers={couriers}
        callCourier={hire.ok ? "/painel/motoboys/nova?agora=1" : undefined}
        quotes={quotes}
        words={words}
        enrollments={enrollments}
        doors={atDoor.length}
      />
    </div>
  );
}
