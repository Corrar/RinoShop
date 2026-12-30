import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Back } from "@/components/painel/clients/back";
import { ClientForm } from "@/components/painel/clients/client-form";
import { requireClients } from "@/lib/clients/gate";
import { quiet } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { orderIdSchema } from "@/lib/order-id";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { phoneDigits } from "@/lib/utils";

export const metadata: Metadata = { title: "Nova ficha" };

export default async function NewClientPage({ searchParams }: PageProps<"/painel/pacientes/novo">) {
  const { store, kit } = await requireClients();
  const orderId = orderIdSchema.safeParse((await searchParams).pedido).data;
  const order = orderId
    ? await quiet("ler o pedido", () => db.order.findFirst({ where: { id: orderId, storeId: store.id }, select: { id: true, customerName: true, customerPhone: true, clientId: true } }))
    : null;
  // na resposta do próprio salvar esta página é desenhada de novo, já com a ficha ligada: aí quem sai é o formulário
  if (order?.clientId && !(await headers()).has("next-action")) redirect(`/painel/pacientes/${order.clientId}`);
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <Back href="/painel/pacientes" label={kit.people.many} />
      <h1 className="text-[26px] font-bold tracking-[-0.03em] text-ink">Novo {kit.people.one.toLowerCase()}</h1>
      <ClientForm ddd={phoneDigits(store.whatsapp).slice(0, 2) || undefined} client={{ name: order?.customerName ?? "", phone: phoneDigits(order?.customerPhone), data: clientDataSchema.parse({}) }} orderId={order?.id} today={slotDay(new Date(), 0, storeZone(store.state))} />
    </div>
  );
}
