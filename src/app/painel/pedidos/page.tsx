import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { getOrderBoard } from "@/lib/orders";
import { PageHeader } from "@/components/ui/misc";
import { OrdersTabs } from "@/components/painel/orders-tabs";
import { OrderBoard } from "@/components/painel/order-board";

export const metadata: Metadata = { title: "Pedidos" };

export default async function PainelPedidosPage() {
  const { store } = await requireMerchant();
  const orders = await getOrderBoard(store.id);
  const newCount = orders.filter((o) => o.status === "NEW").length;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        eyebrow="Vendas"
        emoji="🧾"
        title="Pedidos"
        description="Os pedidos feitos no seu cardápio chegam aqui na hora, com som. Aceite, avise quando sair ou ficar pronto e conclua."
      />
      <OrdersTabs active="ao-vivo" newCount={newCount} />
      <OrderBoard
        initial={orders}
        acceptingOrders={store.acceptingOrders}
        storeName={store.name}
        storeOpen={store.status === "ACTIVE"}
      />
    </div>
  );
}
