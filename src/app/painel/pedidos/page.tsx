import { storeZone } from "@/lib/store-zone";
import { acceptingNow } from "@/lib/order-pause";
import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { getBoardOrder, getOrderBoard } from "@/lib/orders";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { storeKindOf } from "@/lib/verticals";
import { pushPublicKey } from "@/lib/push";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { OpenNotice, openNotice } from "@/components/painel/board-open";
import { OrderBoard } from "@/components/painel/order-board";
import { listCouriers } from "@/lib/staff";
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
  const [orders, pushKey, gcal, couriers, quotes] = await Promise.all([getOrderBoard(store.id), pushPublicKey(), googleCalendarStatus(store.id), listCouriers(store.id), getQuoteDesk(store.id)]);
  const newCount = orders.filter((o) => o.status === "NEW").length;
  const openInList = !openId || orders.some((o) => o.id === openId);
  const found = openInList ? null : await getBoardOrder(store.id, openId);
  const notice = openNotice({ inList: openInList, found });
  // o relógio do cartão ("há 3 min") começa na hora do servidor: assim o HTML e a hidratação batem
  const renderedAt = new Date().getTime();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <OrdersHeader active="ao-vivo" newCount={newCount} newQuotes={quotes.newQuotes} />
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
        slug={store.slug}
        initial={orders}
        tz={storeZone(store.state)}
        acceptingOrders={acceptingNow(store)}
        pausedUntil={acceptingNow(store) ? null : (store.pausedUntil?.toISOString() ?? null)}
        storeName={store.name}
        storeCity={`${store.city} - ${store.state}`}
        service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"}
        storeOpen={store.status === "ACTIVE"}
        pushKey={pushKey}
        renderedAt={renderedAt}
        openId={openId}
        startTab={startTab}
        couriers={couriers}
        quotes={quotes}
      />
    </div>
  );
}
