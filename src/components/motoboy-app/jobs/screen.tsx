import type { ReactNode } from "react";
import { Bell, ChevronDown } from "lucide-react";
import Link from "next/link";
import { DealRow, InviteCard, JobRow } from "@/components/motoboy/lists";
import { PushCard } from "@/components/motoboy/push-card";
import { card, Empty, inkButton, PageHead, ScamNote } from "@/components/motoboy/ui";
import type { CourierDeals, CourierProfilePage, DealRow as Deal, JobsView } from "@/lib/courier/queries-courier";
import type { Mode } from "@/lib/courier/types";
import { Agenda, Block, StepCard } from "./agenda";
import { WeekRow } from "./week-row";
import { noJobsText, splitDays, type RiderDay } from "./days";

export type JobsData = {
  deals: CourierDeals; days: RiderDay[]; open: JobsView; s: Pick<CourierProfilePage["situation"], "key" | "title" | "text" | "canAccept">; mode: Mode;
  /** a rede não abriu em nenhuma cidade dele */
  abroad: boolean;
  pushKey: string | null; now: string;
  /** os dias e horários que ele marcou */
  week: string[];
};

/** Trabalhos de quem é da rede: o que espera a resposta dele, a agenda, o que falta acertar, as vagas e o que já passou */
export function JobsScreen({ deals, days, open, s, mode, abroad, pushKey, now, week }: JobsData) {
  const invites = deals.waiting.filter((d) => d.state === "ANSWER");
  const { asks, agenda, settling } = splitDays(days, now);
  const pending = invites.length + asks.length;
  const byId = new Map([...deals.booked, ...deals.past].map((d) => [d.id, d]));
  // a etiqueta é a do dia que falta, não a do primeiro dia do combinado
  const owed = settling.flatMap((d) => (byId.has(d.dealId) ? [{ key: d.id, deal: { ...byId.get(d.dealId)!, next: d } }] : []));
  const sent = deals.waiting.filter((d) => d.state === "WAITING");
  // a vaga em que ele já entrou está em cima, como combinado
  const jobs = open.jobs.filter((j) => !j.deal);

  return (
    <>
      <PageHead title="Trabalhos" sub={pending ? undefined : agenda.length ? "Nada esperando sua resposta." : undefined} />

      {!s.canAccept && mode !== "OFF" && (
        <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
          <div>
            <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">{s.title}</h2>
            <p className="mt-1 text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">{s.text}</p>
          </div>
          <Link href={s.key === "PAUSED" ? "/motoboy/perfil#relato" : "/motoboy/perfil"} className={inkButton}>
            {s.key === "PAUSED" ? "Contar o meu lado" : "Ver meu cadastro"}
          </Link>
        </section>
      )}

      {pending > 0 && (
        <>
          <Block title="Esperando você" count={pending} alert />
          {invites.map((d) => (
            <InviteCard key={d.id} deal={d} now={now} at="app" />
          ))}
          {asks.map((d) => (
            <StepCard key={d.id} day={d} now={now} />
          ))}
        </>
      )}

      {agenda.length > 0 && (
        <>
          <Block title="Agenda" />
          <Agenda days={agenda} now={now} />
        </>
      )}

      {owed.length > 0 && <Rows title="A acertar e receber" rows={owed} now={now} />}
      {sent.length > 0 && <Rows title="Esperando a loja" rows={sent.map((d) => ({ key: d.id, deal: d }))} now={now} />}

      <Block title="Vagas abertas" count={jobs.length} />
      <WeekRow week={week} />
      {jobs.length > 0 ? (
        jobs.map((j) => <JobRow key={j.code} job={j} now={now} at="app" />)
      ) : (
        <Empty icon={<Bell />} title={noJobsText({ mode, abroad, key: s.key, cities: open.cities, some: open.jobs.length > 0 })} />
      )}
      {mode === "ON" && <PushCard pushKey={pushKey} />}
      <ScamNote />

      {deals.past.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-1 text-[13px] font-semibold text-fg-2 [&::-webkit-details-marker]:hidden">
            Já passaram ({deals.past.length})
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <Sheet>
            {deals.past.map((d) => (
              <DealRow key={d.id} deal={d} now={now} at="app" />
            ))}
          </Sheet>
        </details>
      )}
    </>
  );
}

const Sheet = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line overflow-hidden rounded-[20px] vd sm:rounded-[26px]">{children}</div>;

function Rows({ title, rows, now }: { title: string; rows: { key: string; deal: Deal }[]; now: string }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <Block title={title} count={rows.length} />
      <Sheet>
        {rows.map((r) => (
          <DealRow key={r.key} deal={r.deal} now={now} at="app" />
        ))}
      </Sheet>
    </section>
  );
}
