import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getBoardOrder } from "@/lib/orders";
import { memberOf } from "@/lib/staff";
import { storeKindOf } from "@/lib/verticals";
import { OrderTicket } from "@/components/painel/order-ticket";

export const metadata: Metadata = { title: "Comanda" };

export default async function TeamPrintPage({ params }: PageProps<"/equipe/[slug]/pedido/[id]/imprimir">) {
  const { slug, id } = await params;
  const user = await requireUser(undefined, `/equipe/${slug}/pedido/${id}/imprimir`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const o = await getBoardOrder(m.store.id, id);
  if (!o) notFound();
  return <OrderTicket o={o} storeName={m.store.name} service={storeKindOf({ categorySlug: m.store.category.slug, offersServices: m.store.offersServices }) === "service"} />;
}
