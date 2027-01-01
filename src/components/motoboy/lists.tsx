import Link from "next/link";
import { Bike, CalendarCheck, ChevronRight, Clock3 } from "lucide-react";
import type { DealView } from "@/lib/courier/deal-view";
import type { DealRow as Deal, JobCard } from "@/lib/courier/queries-courier";
import { type Place, PLACES } from "@/lib/courier/places";
import { DEAL_TAG, dealTag, keepMoney, momentText } from "./text";
import { card, inkButton, Tag, upper } from "./ui";

/* `at`: a lista está no site ou no app do motoboy; o link abre no mesmo lugar */

const BIKE = { COURIER: "Sua moto", STORE: "Moto da loja", ANY: "Sua moto ou a da loja" } as const;

/** Uma vaga na lista: quem, quando e quanto. O resto fica na página dela */
export function JobRow({ job, now, at = "site" }: { job: JobCard; now: string; at?: Place }) {
  const { terms: t, summary: s } = job;
  const left = job.days.filter((d) => d.free).length;
  const mine = job.deal && DEAL_TAG[job.deal.state];
  return (
    <Link href={job.deal ? PLACES[at].deal(job.deal.id) : PLACES[at].job(job.code)} className={`${card} press grid grid-cols-[minmax(0,1fr)] gap-2 transition-colors hover:bg-sunken/40`}>
      <span className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[13px] text-fg-2">
          <b className="font-semibold text-ink">{job.storeName}</b> · {job.city}
        </span>
        {mine ? <Tag tone={mine.tone}>{mine.label}</Tag> : job.kind === "URGENT" ? <Tag tone="bad">Para agora</Tag> : null}
      </span>
      <span className="text-[16px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[18px]">{keepMoney(s.pay)}</span>
      <span className="text-[13.5px] leading-snug text-fg">{upper(s.when)}</span>
      <span className="flex items-center justify-between gap-3 border-t border-line pt-2 text-[12.5px] text-fg-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <Bike className="size-3.5" aria-hidden /> {BIKE[t.bike]}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock3 className="size-3.5" aria-hidden /> Até {momentText(job.until, now, t.tz)}
          </span>
          {job.fits && (
            <span className="inline-flex items-center gap-1 font-semibold text-ink">
              <CalendarCheck className="size-3.5" aria-hidden /> Nos seus dias
            </span>
          )}
          {job.days.length > 1 && left < job.days.length && <span>{left === 1 ? "Falta 1 dia" : `Faltam ${left} dias`}</span>}
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
      </span>
    </Link>
  );
}

/** Convite ou proposta que espera a resposta dele, em cima das vagas: o prazo pode ser de 30 minutos */
export function InviteCard({ deal, now, at = "site" }: { deal: DealView; now: string; at?: Place }) {
  return (
    <article className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div className="grid gap-1">
        <div className="flex items-center justify-between gap-2">
          <Tag tone={DEAL_TAG.ANSWER.tone}>{DEAL_TAG.ANSWER.label}</Tag>
          <span className="text-[12.5px] text-fg-2">Até {momentText(deal.expiresAt, now, deal.terms.tz)}</span>
        </div>
        <h3 className="mt-1 text-balance text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere] sm:text-[20px]">
          {deal.kind === "INVITE" ? `${deal.storeName} quer você` : `${deal.storeName} espera sua resposta`}
        </h3>
        <p className="text-[13px] leading-snug text-fg-2 sm:text-[14px]">
          {upper(deal.summary.when)}. {keepMoney(deal.summary.pay)}
        </p>
      </div>
      <Link href={PLACES[at].deal(deal.id)} className={`${inkButton} w-full`}>
        Ver e responder
      </Link>
    </article>
  );
}

/** Um combinado na lista, com a etapa de agora na etiqueta. O valor de fora da cidade fica para a página dele */
export function DealRow({ deal, now, at = "site" }: { deal: Deal; now: string; at?: Place }) {
  const tag = dealTag(deal);
  const { tz } = deal.terms;
  const line = deal.state === "ANSWER" ? `Responda até ${momentText(deal.expiresAt, now, tz)}` : deal.state === "WAITING" ? `Vale até ${momentText(deal.expiresAt, now, tz)}` : keepMoney(deal.summary.pay.replace(/ \(.*\)$/, ""));
  return (
    <Link href={PLACES[at].deal(deal.id)} className="flex min-h-[64px] items-center gap-3 px-3.5 py-3 transition-colors hover:bg-sunken/60 active:bg-sunken sm:px-5">
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <b className="min-w-0 truncate text-[14.5px] font-semibold text-ink">{deal.storeName}</b>
          <Tag tone={tag.tone}>{tag.label}</Tag>
        </span>
        <span className="text-[13px] leading-snug text-fg">{upper(deal.next?.when ?? deal.summary.when)}</span>
        <span className="text-[12.5px] leading-snug text-fg-2">{line}</span>
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
    </Link>
  );
}
