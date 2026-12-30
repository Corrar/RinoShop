import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntryPage } from "@/components/painel/nutrition/entry-page";
import { AssessForm } from "@/components/painel/nutrition/assess-form";
import { firstBack } from "@/components/painel/nutrition/first-back";
import { requireClients } from "@/lib/clients/gate";
import { getClient, listRecords } from "@/lib/clients/server";
import { foldsStale } from "@/lib/nutrition/calc";
import { blankForm, toForm } from "@/lib/nutrition/form";
import { readId, todayAt, visitDay } from "@/lib/nutrition/save";

export const metadata: Metadata = { title: "Avaliar" };

/** `corrigir`: abre uma avaliação salva. `visita`: consulta da agenda que ela conclui. `pedido`: consulta do app, que só dá o dia */
export default async function AssessPage(props: PageProps<"/painel/pacientes/[id]/avaliar">) {
  const [{ id }, query, { store }] = await Promise.all([props.params, props.searchParams, requireClients()]);
  const clientId = readId(id);
  const client = clientId && (await getClient(store.id, clientId));
  if (!client) notFound();
  if (client.broken) return <EntryPage client={client} title="Avaliar" />;

  const { records } = await listRecords(store.id, client.id, "NUTRI", { voided: true });
  const open = query.corrigir ? records.find((r) => r.id === query.corrigir) : undefined;
  if (query.corrigir && !open) notFound();
  const { birth, sex, pregnant } = client.data;
  const past = records
    .filter((r) => r !== open && !r.data.voidedAt)
    .map(({ day, data: { weightG, heightMm, waistMm, hipMm, armMm, abdomenMm, thighMm, calfMm, fat } }) => ({ day, a: { weightG, heightMm, waistMm, hipMm, armMm, abdomenMm, thighMm, calfMm, fat: foldsStale(fat, sex) ? null : fat } }));
  const today = todayAt(store);
  const visit = readId(query.visita);
  const day = await visitDay(store, client.id, visit, readId(query.pedido));
  const last = past[0]?.a;
  // a altura quase não muda: já vem a última
  const start = open ? toForm(open.data, open.day) : { ...blankForm(day), height: last ? toForm({ ...last, conduct: "" }, day).height : "", fat: last?.fat?.method ?? ("BIO" as const) };

  return (
    <EntryPage client={client} title={open ? "Corrigir avaliação" : "Avaliar"} voided={Boolean(open?.data.voidedAt)}>
      <AssessForm
        clientId={client.id}
        // corrigindo, vale se ela estava gestante naquele dia
        person={{ birth, sex, pregnant: open?.data.pregnant ?? pregnant }}
        foldSex={open?.data.fat?.method === "JP3" ? open.data.fat.sex : null}
        past={past}
        start={start}
        today={today}
        returnOn={client.returnOn}
        lastBack={firstBack({ ...store, categorySlug: store.category.slug }, client, records)}
        editing={open && { id: open.id, voided: Boolean(open.data.voidedAt) }}
        visit={open ? undefined : visit}
      />
    </EntryPage>
  );
}
