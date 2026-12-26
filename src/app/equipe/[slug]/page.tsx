import { storeZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getBoardOrder, getOrderBoard } from "@/lib/orders";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { acceptingNow } from "@/lib/order-pause";
import { pushPublicKey } from "@/lib/push";
import { courierDeliveries, listCouriers, memberOf } from "@/lib/staff";
import { storeKindOf } from "@/lib/verticals";
import { OpenNotice, openNotice } from "@/components/painel/board-open";
import { OrderBoard } from "@/components/painel/order-board";
import { DeliveryList } from "@/components/equipe/delivery-list";
import { LeaveButton } from "@/components/equipe/leave-button";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { TeamHeader } from "@/components/equipe/team-header";
import { TeamTabs } from "@/components/equipe/team-tabs";

export const metadata: Metadata = { title: "Pedidos" };

/** Atendente: o quadro de pedidos da loja. Entregador: só as entregas dele. */
export default async function TeamStorePage(props: PageProps<"/equipe/[slug]">) {
  const { slug } = await props.params;
  const { pedido } = await props.searchParams;
  const openId = typeof pedido === "string" ? pedido.slice(0, 40) : null;
  // o aviso no celular abre direto no pedido: entrar na conta não pode perder qual era
  const user = await requireUser(undefined, `/equipe/${slug}${openId ? `?pedido=${encodeURIComponent(openId)}` : ""}`);
  const m = await memberOf(user.id, slug);
  if (!m) redirect("/equipe");
  const { store } = m;
  const city = `${store.city} - ${store.state}`;

  if (m.role === "COURIER") {
    const [list, pushKey] = await Promise.all([courierDeliveries(m.id, store.id), pushPublicKey()]);
    return (
      <div className="mx-auto max-w-[560px]">
        <TeamHeader store={store} subtitle={`${m.name} · Entregador`} />
        <DeliveryList slug={store.slug} {...list} storeCity={city} storePhone={store.whatsapp || store.phone} pushKey={pushKey} />
        <LeaveButton slug={store.slug} />
      </div>
    );
  }

  const [orders, pushKey, couriers, quotes] = await Promise.all([getOrderBoard(store.id), pushPublicKey(), listCouriers(store.id), getQuoteDesk(store.id)]);
  const openInList = !openId || orders.some((o) => o.id === openId);
  const found = openInList ? null : await getBoardOrder(store.id, openId);
  const notice = openNotice({ inList: openInList, found });
  return (
    <>
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <TeamTabs slug={store.slug} active="pedidos" newCount={orders.filter((o) => o.status === "NEW").length} newQuotes={quotes.newQuotes} />
      <AutoPrint slug={store.slug} storeName={store.name} service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"} team={store.slug} />
      {notice && (
        <div className="mb-5">
          <OpenNotice kind={notice} number={found?.number ?? null} history={false} />
        </div>
      )}
      <OrderBoard
        team={store.slug}
        slug={store.slug}
        initial={orders}
        tz={storeZone(store.state)}
        acceptingOrders={acceptingNow(store)}
        pausedUntil={acceptingNow(store) ? null : (store.pausedUntil?.toISOString() ?? null)}
        storeName={store.name}
        storeCity={city}
        service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"}
        storeOpen={store.status === "ACTIVE"}
        pushKey={pushKey}
        renderedAt={new Date().getTime()}
        openId={openId}
        couriers={couriers}
        quotes={quotes}
      />
      <LeaveButton slug={store.slug} />
    </>
  );
}
