import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getBoardOrder } from "@/lib/orders";
import { memberOf } from "@/lib/staff";
import { printStore } from "@/lib/printer/store";
import { OrderTicket } from "@/components/painel/order-ticket";

export const metadata: Metadata = { title: "Comanda" };

export default async function TeamPrintPage({ params }: PageProps<"/equipe/[slug]/pedido/[id]/imprimir">) {
  const { slug, id } = await params;
  const user = await requireUser(undefined, `/equipe/${slug}/pedido/${id}/imprimir`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const o = await getBoardOrder(m.store.id, id);
  if (!o) notFound();
  return <OrderTicket o={o} slug={m.store.slug} at={new Date().toISOString()} {...printStore(m.store)} />;
}
