import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { getBoardOrder } from "@/lib/orders";
import { OrderTicket } from "@/components/painel/order-ticket";
import { printStore } from "@/lib/printer/store";

export const metadata: Metadata = { title: "Comanda" };

export default async function PrintOrderPage({ params }: PageProps<"/painel/pedidos/[id]/imprimir">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const o = await getBoardOrder(store.id, id);
  if (!o) notFound();
  return <OrderTicket o={o} slug={store.slug} at={new Date().toISOString()} {...printStore(store)} />;
}
