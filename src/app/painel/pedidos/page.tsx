import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { getOrderBoard } from "@/lib/orders";
import { storeKindOf } from "@/lib/verticals";
import { pushPublicKey } from "@/lib/push";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { OrderBoard } from "@/components/painel/order-board";

export const metadata: Metadata = { title: "Pedidos" };

export default async function PainelPedidosPage() {
  const { store } = await requireMerchant();
  const [orders, pushKey] = await Promise.all([getOrderBoard(store.id), pushPublicKey()]);
  const newCount = orders.filter((o) => o.status === "NEW").length;
  // o relógio do cartão ("há 3 min") começa na hora do servidor: assim o HTML e a hidratação batem
  const renderedAt = new Date().getTime();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <OrdersHeader active="ao-vivo" newCount={newCount} />
      <OrderBoard
        initial={orders}
        acceptingOrders={store.acceptingOrders}
        storeName={store.name}
        storeCity={`${store.city} - ${store.state}`}
        service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"}
        storeOpen={store.status === "ACTIVE"}
        pushKey={pushKey}
        renderedAt={renderedAt}
      />
    </div>
  );
}
