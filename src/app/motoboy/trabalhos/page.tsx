import type { Metadata } from "next";
import type { CourierProfile } from "@prisma/client";
import Link from "next/link";
import { Bell, CalendarDays, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { DealRow, InviteCard, JobRow } from "@/components/motoboy/lists";
import { Live } from "@/components/motoboy/live";
import { PushCard } from "@/components/motoboy/push-card";
import { card, Empty, inkButton, PageHead, ScamNote, textButton } from "@/components/motoboy/ui";
import { Agenda, Block, StepCard } from "@/components/motoboy-app/jobs/agenda";
import { noJobsText, splitDays } from "@/components/motoboy-app/jobs/days";
import { riderDays } from "@/components/motoboy-app/jobs/load";
import { requireRider } from "@/lib/courier/app-access";
import { network } from "@/lib/courier/gate";
import { situationOf } from "@/lib/courier/profile";
import { courierDeals, jobsForCourier, type DealRow as Deal } from "@/lib/courier/queries-courier";
import { pushPublicKey } from "@/lib/push";

export const metadata: Metadata = { title: "Trabalhos" };

/** Trabalhos: o que espera a resposta dele, a agenda, o que falta acertar, as vagas e o que já passou */
export default async function RiderJobsPage() {
  const { profile } = await requireRider("/motoboy/trabalhos");
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-3">{profile ? <Network profile={profile} /> : <StoreOnly />}</div>;
}

/** Quem entrega só para a loja que o cadastrou: não há combinado nem vaga para mostrar */
function StoreOnly() {
  return (
    <>
      <PageHead title="Trabalhos" />
      <Empty icon={<CalendarDays />} title="Seus dias de trabalho são combinados direto com a loja.">
        <Link href="/motoboys" className={textButton}>
          Conhecer a rede de motoboys
        </Link>
      </Empty>
    </>
  );
}

async function Network({ profile }: { profile: CourierProfile }) {
  const at = new Date();
  const now = at.toISOString();
  const [deals, days, net, s, open] = await Promise.all([courierDeals(profile.id, at), riderDays(profile.id, at), network(), situationOf(profile, at), jobsForCourier(profile.id, at)]);
  const invites = deals.waiting.filter((d) => d.state === "ANSWER");
  const { asks, agenda, settling } = splitDays(days, now);
  const pending = invites.length + asks.length;
  const byId = new Map([...deals.booked, ...deals.past].map((d) => [d.id, d]));
  // a etiqueta é a do dia que falta, não a do primeiro dia do combinado
  const owed = settling.flatMap((d) => (byId.has(d.dealId) ? [{ key: d.id, deal: { ...byId.get(d.dealId)!, next: d } }] : []));
  const sent = deals.waiting.filter((d) => d.state === "WAITING");
  // a vaga em que ele já entrou está em cima, como combinado
  const jobs = open.jobs.filter((j) => !j.deal);
  const abroad = [profile.citySlug, ...profile.alsoCities].filter((c) => net.cities.includes(c)).length === 0;

  return (
    <>
      <Live />
      <PageHead title="Trabalhos" sub={pending ? undefined : agenda.length ? "Nada esperando sua resposta." : undefined} />

      {!s.canAccept && net.mode !== "OFF" && (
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
      {jobs.length > 0 ? (
        jobs.map((j) => <JobRow key={j.code} job={j} now={now} at="app" />)
      ) : (
        <Empty icon={<Bell />} title={noJobsText({ mode: net.mode, abroad, key: s.key, cities: open.cities, some: open.jobs.length > 0 })} />
      )}
      {net.mode === "ON" && <PushCard pushKey={await pushPublicKey()} />}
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

const Sheet = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]">{children}</div>;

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
