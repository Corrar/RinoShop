import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Back } from "@/components/painel/clients/back";
import { ClientSheet } from "@/components/painel/clients/client-sheet";
import { requireClients } from "@/lib/clients/gate";
import { intakeOf } from "@/lib/clients/intake";
import { clientPlan, leftVisits, suggestNext } from "@/lib/clients/plan";
import { getClient, listRecords, owesReturn, quiet } from "@/lib/clients/server";
import { db } from "@/lib/db";
import { monthlyKit } from "@/lib/monthly";
import { orderIdSchema } from "@/lib/order-id";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { packOf } from "@/lib/trade-packs";
import { nextVisit } from "@/lib/visits";

// sem o nome da pessoa: o título fica no histórico do navegador
export const metadata: Metadata = { title: "Ficha" };

export default async function ClientPage({ params }: PageProps<"/painel/pacientes/[id]">) {
  const { store, kit } = await requireClients();
  const id = orderIdSchema.safeParse((await params).id).data;
  const client = id ? await getClient(store.id, id) : null;
  if (!client) notFound();
  const where = { storeId: store.id, clientId: client.id };
  const now = new Date();
  const [assessments, plans, reports, visits, next, intake, monthly, left] = await Promise.all([
    listRecords(store.id, client.id, "NUTRI", { voided: true }),
    listRecords(store.id, client.id, "PLAN", { voided: true }),
    quiet("ler os relatórios", () => db.clientReport.findMany({ where, select: { id: true, createdAt: true, openedAt: true }, orderBy: { createdAt: "desc" } })),
    quiet("ver as consultas", () => db.storeVisit.count({ where: { ...where, status: { not: "CANCELLED" } } })),
    nextVisit(store.id, client.id, now),
    intakeOf(store.id, client.id, now),
    clientPlan(store.id, client.id, now),
    leftVisits(store.id, client.id, now),
  ]);
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  // já veio ou já pediu horário: a data antiga não vale mais, como na fila
  const returnOn = !next && client.returnOn && (await owesReturn(store.id, client.id, today)) ? client.returnOn : null;
  const suggestion = returnOn ? await suggestNext(store.id, client, now) : null;
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <Back href="/painel/pacientes" label={kit.people.many} />
      <ClientSheet
        client={client}
        assessments={assessments.records}
        plans={plans.records}
        reports={reports}
        unread={assessments.broken + plans.broken}
        hasVisits={visits > 0}
        intake={intake}
        next={next}
        returnOn={returnOn}
        suggestion={suggestion}
        monthly={monthly}
        left={left}
        word={monthlyKit(packOf({ ...store, categorySlug: store.category.slug })?.id)?.word}
        today={today}
        tz={tz}
      />
    </div>
  );
}
