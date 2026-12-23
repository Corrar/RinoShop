import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { getBoardOrder } from "@/lib/orders";
import { OrderTicket } from "@/components/painel/order-ticket";
import { storeKindOf } from "@/lib/verticals";

export const metadata: Metadata = { title: "Comanda" };

export default async function PrintOrderPage({ params }: PageProps<"/painel/pedidos/[id]/imprimir">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const o = await getBoardOrder(store.id, id);
  if (!o) notFound();
  return <OrderTicket o={o} storeName={store.name} service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"} />;
}
