import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Back } from "@/components/painel/clients/back";
import { ClientForm } from "@/components/painel/clients/client-form";
import { requireClients } from "@/lib/clients/gate";
import { getClient } from "@/lib/clients/server";
import { orderIdSchema } from "@/lib/order-id";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Editar ficha" };

export default async function EditClientPage({ params }: PageProps<"/painel/pacientes/[id]/editar">) {
  const { store } = await requireClients();
  const id = orderIdSchema.safeParse((await params).id).data;
  const c = id ? await getClient(store.id, id) : null;
  if (!c) notFound();
  // ficha que não abriu apareceria vazia aqui, e salvar perderia tudo
  if (c.broken) redirect(`/painel/pacientes/${c.id}`);
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <Back href={`/painel/pacientes/${c.id}`} label="Ficha" />
      <h1 className="text-[26px] font-bold tracking-[-0.03em] text-ink">Editar ficha</h1>
      <ClientForm client={{ id: c.id, name: c.name, phone: c.phone, data: c.data }} today={slotDay(new Date(), 0, storeZone(store.state))} />
    </div>
  );
}
