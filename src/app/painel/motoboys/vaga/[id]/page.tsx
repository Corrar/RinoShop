import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown, ChevronRight, Hourglass, UsersRound } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { storeJobView, type Candidate } from "@/lib/courier/queries-store";
import { momentText } from "@/components/motoboy/text";
import { storeZone, type StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { Back } from "@/components/painel/courier/back";
import { DealFacts } from "@/components/painel/courier/deal-facts";
import { CloseJob } from "@/components/painel/courier/job-parts";
import { LiveRefresh } from "@/components/painel/courier/live";
import { offerText } from "@/components/painel/courier/rider-row";
import { ShareText } from "@/components/painel/courier/share-buttons";
import { Empty, Glance, nb, Notice, pillInk, recordText, RiderPhoto } from "@/components/painel/courier/ui";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Vaga para motoboy" };

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const STATE = { OPEN: { text: "Aberta", tone: "mint" }, FULL: { text: "Preenchida", tone: "neutral" }, ENDED: { text: "Encerrada", tone: "neutral" } } as const;

export default async function VagaPage(props: { params: Promise<{ id: string }> }) {
  const { store } = await requireMerchant();
  const { id } = await props.params;
  const now = new Date();
  const tz = storeZone(store.state);
  const v = await storeJobView(store.id, id, now);
  if (!v) notFound();
  const { job, candidates, chosen } = v;
  const open = job.state === "OPEN";
  const several = job.slots > 1 || job.places.length > 1;
  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-[minmax(0,1fr)] gap-4">
      <LiveRefresh />
      <Back href="/painel/motoboys?aba=vagas" label="Vagas" />
      <header className="px-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATE[job.state].tone}>{STATE[job.state].text}</Badge>
          {job.kind === "URGENT" && <Badge tone="amber">Chamar agora</Badge>}
        </div>
        <h1 className="mt-2 text-balance text-[24px] font-bold leading-[1.1] tracking-[-0.035em] text-ink">{upper(job.summary.when)}</h1>
        <p className="mt-1.5 text-[14.5px] leading-snug text-fg-2">{nb(job.summary.pay)}</p>
        {open && <p className="mt-0.5 text-[13px] text-fg-2">Recebe candidatos até {momentText(job.until, now.toISOString(), tz)}.</p>}
      </header>

      {v.quiet && <Notice>Ninguém respondeu ainda. Mande a vaga no grupo do WhatsApp.</Notice>}

      {(open || candidates.length + v.back.length > 0) && (
        <section aria-labelledby="candidatos" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h2 id="candidatos" className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">Candidatos{candidates.length > 0 && ` (${candidates.length})`}</h2>
          {candidates.length === 0 ? (
            <Empty icon={<UsersRound />} title="Ninguém se candidatou ainda." text="Mande a vaga no grupo do WhatsApp.">
              {open && <ShareText text={v.groupText} label="Mandar no grupo" />}
            </Empty>
          ) : (
            <>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">{candidates.map((c) => <CandidateCard key={c.id} c={c} now={now} tz={tz} />)}</ul>
              {candidates.length > 1 && <p className="px-1 text-[12.5px] text-fg-2">Primeiro quem já trabalhou com você, depois a ordem de chegada.</p>}
              {open && <ShareText text={v.groupText} label="Mandar no grupo" quiet />}
            </>
          )}
          {v.back.map((d) => (
            <Link key={d.id} href={`/painel/motoboys/combinado/${d.id}`} className="rounded-[18px] bg-sunken px-4 py-3 text-[13.5px] leading-snug text-fg-2 transition-colors hover:text-ink">
              <b className="font-semibold text-ink">Falta {d.name} aceitar de novo.</b> Um dado do cadastro dele foi corrigido.
            </Link>
          ))}
        </section>
      )}

      {chosen.length > 0 && (
        <section aria-labelledby="fechados" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h2 id="fechados" className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">Contratos fechados</h2>
          <ul className="divide-y divide-line rounded-[24px] bg-card px-4 shadow-float">
            {chosen.map((d) => (
              <li key={d.id}>
                <Link href={`/painel/motoboys/combinado/${d.id}`} className="flex min-h-14 items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[15px] font-semibold text-ink">{d.courierName}</b>
                    <span className="block text-[13px] leading-snug text-fg-2">{upper(d.summary.when)}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="group rounded-[24px] bg-card shadow-float">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          <span className="flex-1">Ver a vaga completa</span>
          <ChevronDown className="size-5 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="px-4 pb-4">
          <DealFacts view={job} />
          {several && (
            <ul className="mt-3 grid gap-1 border-t border-line pt-3 text-[13.5px] text-fg-2">
              {job.places.map((p) => (
                <li key={p.start} className="flex justify-between gap-3"><span>{upper(p.when)}</span><span className="tabular-nums text-ink">{p.taken} de {job.slots}</span></li>
              ))}
            </ul>
          )}
        </div>
      </details>
      {open && <CloseJob jobId={job.id} candidates={candidates.length} />}
    </div>
  );
}

function CandidateCard({ c, now, tz }: { c: Candidate; now: Date; tz: StoreZone }) {
  const r = c.rider;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float">
      <Link href={`/painel/motoboys/${r.id}`} prefetch={false} className="-m-2 flex items-center gap-3 rounded-[18px] p-2 transition-colors hover:bg-hover">
        <RiderPhoto name={r.name} photo={r.photo} size={52} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="text-[16.5px] font-semibold leading-tight text-ink">{r.name}</b>
            {r.worked && <Badge tone="mint">Já trabalhou com você</Badge>}
          </span>
          <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">{r.city} · {recordText(r.record)}</span>
          <span className="block text-[13px] leading-snug text-fg-2">{offerText({ ...r, dailyFrom: null, deliveryFrom: null })}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
      </Link>
      {c.otherValue && <p className="rounded-[14px] bg-amber-soft px-3 py-2 text-[14px] font-semibold text-amber-deep">Outro valor: {nb(c.otherValue)}</p>}
      <Glance items={r.items} mei={r.mei} missing={c.missingText} />
      {c.problem ? (
        <p className="rounded-[14px] bg-sunken px-3 py-2.5 text-[13.5px] leading-snug text-fg-2">{c.problem}</p>
      ) : (
        <div className="grid gap-1.5">
          <Link href={`/painel/motoboys/combinado/${c.id}`} className={cn(pillInk, "w-full")}>Escolher e fechar contrato</Link>
          <p className="inline-flex items-center justify-center gap-1 text-[12px] text-fg-3"><Hourglass className="size-3" aria-hidden /> Vale até {momentText(c.expiresAt, now.toISOString(), tz)}</p>
        </div>
      )}
    </li>
  );
}
