import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntryPage } from "@/components/painel/nutrition/entry-page";
import { PlanForm } from "@/components/painel/nutrition/plan-form";
import { requireClients } from "@/lib/clients/gate";
import { getClient, listRecords } from "@/lib/clients/server";
import { fillMeals } from "@/lib/nutrition/meals";
import { readId, todayAt } from "@/lib/nutrition/save";

export const metadata: Metadata = { title: "Plano alimentar" };

/** `corrigir`: abre um plano salvo */
export default async function PlanPage(props: PageProps<"/painel/pacientes/[id]/plano">) {
  const [{ id }, query, { store }] = await Promise.all([props.params, props.searchParams, requireClients()]);
  const clientId = readId(id);
  const client = clientId && (await getClient(store.id, clientId));
  if (!client) notFound();
  if (client.broken) return <EntryPage client={client} title="Plano alimentar" />;

  const { records } = await listRecords(store.id, client.id, "PLAN", { voided: true });
  const open = query.corrigir ? records.find((r) => r.id === query.corrigir) : undefined;
  if (query.corrigir && !open) notFound();
  const last = open ? undefined : records.find((r) => !r.data.voidedAt)?.data;
  const today = todayAt(store);

  return (
    <EntryPage client={client} title={open ? "Corrigir plano" : "Plano alimentar"} voided={Boolean(open?.data.voidedAt)}>
      <PlanForm
        clientId={client.id}
        start={open ? { day: open.day, meals: open.data.meals, notes: open.data.notes } : { day: today, meals: fillMeals(), notes: "" }}
        today={today}
        last={last && { meals: last.meals, notes: last.notes }}
        editing={open && { id: open.id, voided: Boolean(open.data.voidedAt) }}
      />
    </EntryPage>
  );
}
