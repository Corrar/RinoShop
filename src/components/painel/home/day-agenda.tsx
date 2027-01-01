import Link from "next/link";
import { ChevronDown, ChevronRight, UserRoundCheck } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClass, ButtonLink } from "@/components/ui/button";
import { dayName } from "@/lib/calendar-grid";
import { agendaOpens } from "@/lib/home-kit";
import type { DayAgendaData, DayPerson } from "@/lib/home/day-agenda";
import type { HomeCtx } from "@/lib/home/types";
import { cn } from "@/lib/utils";
import { ActRow } from "./act-row";
import { ShareTimes } from "./share-times";

/* também no bloco por período (period-agenda.tsx) */
export const NAME = "truncate font-semibold leading-tight tracking-[-0.01em] text-ink";
export const DETAIL = "truncate text-[13px] leading-snug text-fg-2";
export const GO = "size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5";

/** Agenda de hoje: hora, nome e um toque (grupos clients e timed) */
export function DayAgenda({ data, ctx }: { data: DayAgendaData; ctx: HomeCtx }) {
  const { past = [], now, next, rest = [], empty, hours, call, free } = data;
  const agenda = agendaOpens(ctx);
  // sem horário de funcionamento o cliente não marca: vem antes de qualquer conselho, mesmo com gente marcada
  const step = hours ?? empty?.step;
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-1.5 pt-2.5" aria-labelledby="hoje">
      <TodayHead more={agenda ? { href: "/painel/agenda", label: "Ver agenda" } : null} />

      {past.length > 0 && (
        <ul>
          {past.map((p) => (
            <Row key={p.id} p={p} />
          ))}
        </ul>
      )}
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
      {rest.length > 0 && (
        <SeeMore n={rest.length} className="pl-[88px]">
          <ul>
            {rest.map((p) => (
              <Row key={p.id} p={p} />
            ))}
          </ul>
        </SeeMore>
      )}

      {empty && (
        <>
          <div className={cn("grid gap-0.5 px-5 pb-3", past.length > 0 && "border-t border-line-2 pt-3")}>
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
          {call && <FootRow href={call.href} icon={<UserRoundCheck />} title={`${call.count} para chamar de volta`} />}
        </div>
      )}
    </section>
  );
}

/** O que não coube abre ali mesmo: o caminho para a tela inteira já está no título */
export function SeeMore({ n, className, children }: { n: number; className?: string; children: ReactNode }) {
  return (
    <details className="group/more">
      <summary className={cn("flex h-11 cursor-pointer list-none items-center gap-1 text-[13.5px] font-semibold text-fg-2 [&::-webkit-details-marker]:hidden", className)}>
        <span className="group-open/more:hidden">Ver mais {n}</span>
        <span className="hidden group-open/more:inline">Ver menos</span>
        <ChevronDown className="size-4 transition-transform group-open/more:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      {children}
    </details>
  );
}

export function TodayHead({ more }: { more: { href: string; label: string } | null }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 pl-5 pr-2">
      <h2 id="hoje" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
        Hoje
      </h2>
      {more && (
        <Link href={more.href} className="flex h-11 items-center gap-0.5 rounded-full px-3 text-[14px] font-semibold text-ink">
          {more.label} <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

/** Uma linha no pé do cartão: ícone, título e o caminho */
export function FootRow({ href, icon, title, hint }: { href: string; icon: ReactNode; title: string; hint?: string }) {
  return (
    <Link href={href} className="group flex min-h-[60px] items-center gap-3.5 px-4 py-2.5 transition-colors hover:bg-hover active:bg-hover sm:px-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink/[.07] text-ink [&_svg]:size-[19px]" aria-hidden>
        {icon}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <b className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{title}</b>
        {hint && <span className="text-[13px] leading-snug text-fg-2">{hint}</span>}
      </span>
      <ChevronRight className={GO} aria-hidden />
    </Link>
  );
}

const openText = (p: DayPerson) => (p.orderId ? "Abrir pedido" : "Abrir ficha");

/** Quem está sendo atendido */
function Current({ p }: { p: DayPerson }) {
  return (
    <ActRow
      act={p.act ?? null}
      href={p.href}
      name={p.name}
      text={[`${p.time} às ${p.until}`, p.detail].filter(Boolean).join(" · ")}
      open={openText(p)}
      className="rounded-[20px] bg-ink/[.07]"
      link="flex min-h-[72px] items-center gap-3 rounded-[20px] py-3 pl-3.5 pr-3"
      end={<ChevronRight className={GO} aria-hidden />}
      side={
        p.assess ? (
          <Link href={p.assess} aria-label={`Avaliar ${p.name}`} className={buttonClass("ink", "md", "mr-2.5 h-11 shrink-0 text-[14px] font-semibold")}>
            Avaliar
          </Link>
        ) : undefined
      }
    >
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
    </ActRow>
  );
}

/** Uma pessoa na linha do tempo. `when`: o dia, quando não é hoje */
function Row({ p, when }: { p: DayPerson; when?: string }) {
  const detail = [when, p.detail].filter(Boolean).join(" · ");
  return (
    <ActRow
      act={p.act ?? null}
      href={p.href}
      name={p.name}
      text={[when, p.time, p.detail].filter(Boolean).join(" · ")}
      open={openText(p)}
      link="flex min-h-[56px] items-stretch pl-5 pr-4 transition-colors hover:bg-hover active:bg-hover sm:pr-5"
      end={<RowEnd waiting={p.waiting} />}
    >
      <b className="w-[46px] shrink-0 self-center text-[15px] font-bold tracking-[-0.02em] text-ink tabular-nums">{p.time}</b>
      <Rail />
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-0.5 py-2">
        <b className={cn(NAME, "text-[15.5px]")}>{p.name}</b>
        {detail && <span className={DETAIL}>{detail}</span>}
      </span>
    </ActRow>
  );
}

/** A linha que liga uma pessoa à outra. Fica dentro de um `group/item` */
export function Rail() {
  return (
    <span aria-hidden className="relative w-[22px] shrink-0">
      <i className="absolute bottom-0 left-[6px] top-0 w-[1.5px] bg-line-2 group-first/item:top-1/2 group-last/item:bottom-1/2" />
      <i className="absolute left-[3px] top-1/2 size-[7.5px] -translate-y-1/2 rounded-full bg-fg-3" />
    </span>
  );
}

/** O fim da linha: Responder, ou a seta */
export function RowEnd({ waiting }: { waiting: boolean }) {
  return waiting ? (
    <span className="ml-3 shrink-0 self-center rounded-full bg-coral px-3 py-1.5 text-[12.5px] font-semibold leading-none text-white">Responder</span>
  ) : (
    <ChevronRight className={cn(GO, "ml-2 self-center")} aria-hidden />
  );
}
