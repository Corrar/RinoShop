import Link from "next/link";
import { ChevronRight, UserRoundCheck } from "lucide-react";
import { buttonClass, ButtonLink } from "@/components/ui/button";
import { dayName } from "@/lib/calendar-grid";
import { ACCEPTED, agendaOpens } from "@/lib/home-kit";
import type { DayAgendaData, DayPerson } from "@/lib/home/day-agenda";
import type { HomeCtx } from "@/lib/home/types";
import { cn } from "@/lib/utils";
import { ShareTimes } from "./share-times";

const NAME = "truncate font-semibold leading-tight tracking-[-0.01em] text-ink";
const DETAIL = "truncate text-[13px] leading-snug text-fg-2";
const GO = "size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5";

/** Agenda de hoje: hora, nome e um toque (grupos clients e timed) */
export function DayAgenda({ data, ctx }: { data: DayAgendaData; ctx: HomeCtx }) {
  const { now, next, more, empty, hours, call, free } = data;
  const agenda = agendaOpens(ctx);
  // sem horário de funcionamento o cliente não marca: vem antes de qualquer conselho, mesmo com gente marcada
  const step = hours ?? empty?.step;
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-1.5 pt-2.5" aria-labelledby="hoje">
      <div className="flex min-h-11 items-center justify-between gap-3 pl-5 pr-2">
        <h2 id="hoje" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
          Hoje
        </h2>
        {agenda && (
          <Link href="/painel/agenda" className="flex h-11 items-center gap-0.5 rounded-full px-3 text-[14px] font-semibold text-ink">
            Ver agenda <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>

      {now.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 px-2.5 pb-1.5 pt-1">
          {now.map((p) => (
            <Current key={p.id} p={p} />
          ))}
        </ul>
      )}
      {next.length > 0 && (
        <ul>
          {next.map((p) => (
            <Row key={p.id} p={p} />
          ))}
        </ul>
      )}
      {more > 0 && (
        <Link href={agenda ? "/painel/agenda" : ACCEPTED} className="flex h-11 items-center pl-[88px] text-[13.5px] font-medium text-fg-2">
          Mais {more} hoje
        </Link>
      )}

      {empty && (
        <>
          <div className="grid gap-0.5 px-5 pb-3">
            <p className="text-[15.5px] font-semibold leading-tight text-ink">{empty.title}</p>
            {empty.text && <p className="text-[13.5px] leading-snug text-fg-2">{empty.text}</p>}
          </div>
          {empty.next && (
            <ul className="border-t border-line-2">
              <Row p={empty.next} when={dayName(empty.next.day, ctx.today)} />
            </ul>
          )}
        </>
      )}
      {step && (
        <div className="px-5 pb-3 pt-1">
          <ButtonLink href={step.href} variant="ink" className="h-11 w-full text-[14.5px] font-semibold sm:w-auto">
            {step.label}
          </ButtonLink>
        </div>
      )}

      {(call || free) && (
        <div className="divide-y divide-line-2 border-t border-line-2">
          {free && <ShareTimes {...free} day={ctx.today} tz={ctx.tz} />}
          {call && (
            <Link href={call.href} className="group flex min-h-[60px] items-center gap-3.5 px-4 py-2.5 transition-colors hover:bg-hover active:bg-hover sm:px-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink/[.07] text-ink" aria-hidden>
                <UserRoundCheck className="size-[19px]" />
              </span>
              <b className="min-w-0 flex-1 text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{call.count} para chamar de volta</b>
              <ChevronRight className={GO} aria-hidden />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

/** Quem está sendo atendido */
function Current({ p }: { p: DayPerson }) {
  return (
    <li className="flex items-center gap-2 rounded-[20px] bg-ink/[.07] pr-2.5">
      <Link href={p.href} className="group flex min-h-[72px] min-w-0 flex-1 items-center gap-3 rounded-[20px] py-3 pl-3.5">
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-snug text-mint-deep">
            <i className="size-2 shrink-0 rounded-full bg-mint" aria-hidden />
            {p.late ? "Falta avaliar" : "Agora"}
            <span className="font-normal tabular-nums text-fg-2">
              {p.time} às {p.until}
            </span>
          </span>
          <b className={cn(NAME, "text-[18px]")}>{p.name}</b>
          {p.detail && <span className={DETAIL}>{p.detail}</span>}
        </span>
        {!p.assess && <ChevronRight className={GO} aria-hidden />}
      </Link>
      {p.assess && (
        <Link href={p.assess} aria-label={`Avaliar ${p.name}`} className={buttonClass("ink", "md", "h-11 shrink-0 text-[14px] font-semibold")}>
          Avaliar
        </Link>
      )}
    </li>
  );
}

/** Uma pessoa na linha do tempo. `when`: o dia, quando não é hoje */
function Row({ p, when }: { p: DayPerson; when?: string }) {
  const detail = [when, p.detail].filter(Boolean).join(" · ");
  return (
    <li className="group/item">
      <Link href={p.href} className="group flex min-h-[56px] items-stretch pl-5 pr-4 transition-colors hover:bg-hover active:bg-hover sm:pr-5">
        <b className="w-[46px] shrink-0 self-center text-[15px] font-bold tracking-[-0.02em] text-ink tabular-nums">{p.time}</b>
        {/* a linha liga uma hora à outra */}
        <span aria-hidden className="relative w-[22px] shrink-0">
          <i className="absolute bottom-0 left-[6px] top-0 w-[1.5px] bg-line-2 group-first/item:top-1/2 group-last/item:bottom-1/2" />
          <i className="absolute left-[3px] top-1/2 size-[7.5px] -translate-y-1/2 rounded-full bg-fg-3" />
        </span>
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-0.5 py-2">
          <b className={cn(NAME, "text-[15.5px]")}>{p.name}</b>
          {detail && <span className={DETAIL}>{detail}</span>}
        </span>
        {p.waiting ? (
          <span className="ml-3 shrink-0 self-center rounded-full bg-coral px-3 py-1.5 text-[12.5px] font-semibold leading-none text-white">Responder</span>
        ) : (
          <ChevronRight className={cn(GO, "ml-2 self-center")} aria-hidden />
        )}
      </Link>
    </li>
  );
}
