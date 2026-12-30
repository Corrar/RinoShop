"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Banknote, Bike, ChevronLeft, ChevronRight, CircleAlert, FileDown, Fuel, Lock, Plus, ReceiptText, Wallet, Wrench } from "lucide-react";
import { GlassCard } from "@/components/motoboy/glass-card";
import { card, Empty, GroupLabel, inkButton, Note, softButton, Tag, textButton, upper } from "@/components/motoboy/ui";
import { GlassTabs } from "@/components/ui/glass";
import { addDays, ENTRY_KINDS, PERIOD_LABEL, PERIODS, STORE_SAYS_PAID, type DueLine, type EarningLine, type EarningsView, type EntryKind, type Period } from "@/lib/courier/earnings-text";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { list, Row } from "@/components/motoboy-app/profile/rows";
import { toast } from "@/components/ui/toast";
import { DayChart } from "./day-chart";
import { EntryWindow, type EntryStart } from "./entry-window";
import { sendMonthFile } from "./month-file";
import { periodHref } from "./links";

const STEP: Record<Period, { prev: string; next: string }> = {
  dia: { prev: "Dia anterior", next: "Dia seguinte" },
  semana: { prev: "Semana anterior", next: "Semana seguinte" },
  mes: { prev: "Mês anterior", next: "Mês seguinte" },
};
const ICON: Record<EntryKind, ReactNode> = { FUEL: <Fuel />, MAINTENANCE: <Wrench />, OTHER: <ReceiptText />, INCOME: <Banknote /> };
const EXPENSES = ["FUEL", "MAINTENANCE", "OTHER"] as const;

const short = (day: string) => day.slice(5).split("-").reverse().join("/");
const weekday = (day: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const dayName = (day: string, today: string) => `${day === today ? "Hoje" : day === addDays(today, -1) ? "Ontem" : upper(weekday(day))}, ${short(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : `/${day.slice(0, 4)}`}`;
const work = (l: { workDay: string; cancelFee: boolean }) => (l.cancelFee ? `Desmarcado em cima da hora, dia ${short(l.workDay)}` : `Trabalho de ${short(l.workDay)}`);
/** o mesmo sinal na conta e na lista */
const plusOf = (cents: number) => `+\u00a0${money(cents)}`;
const minusOf = (cents: number) => `−\u00a0${money(cents)}`;
const dealHref = (id: string) => `/motoboy/trabalhos/combinado/${id}`;

/** `network`: tem cadastro na rede. O entregador fixo da loja não tem, e só vê o que ele mesmo anota */
export function EarningsScreen({ view: v, network, cashCents = 0 }: { view: EarningsView; network: boolean; /** dinheiro das entregas que ainda vai para a loja */ cashCents?: number }) {
  const [open, setOpen] = useState<EntryStart | null>(null);
  const { from, to, prev, next, label } = v.range;
  const now = from <= v.today && v.today <= to;
  const ref = now ? v.today : from;
  const start = (kind: EntryKind) => setOpen({ kind, day: v.today });
  const spent = EXPENSES.filter((k) => v.byKind[k] > 0);
  const days = [...new Set(v.lines.map((l) => l.day))];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h1 className="px-1 text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink">Ganhos</h1>

      <GlassTabs fill className="[&_a]:h-11!" label="Período" value={v.period} items={PERIODS.map((p) => ({ key: p, label: PERIOD_LABEL[p], href: periodHref(p, ref, v.today) }))} />
      <nav aria-label="Mudar o período" className="flex items-center justify-between gap-1">
        <Step href={periodHref(v.period, prev, v.today)} label={STEP[v.period].prev} icon={<ChevronLeft />} />
        <div className="min-w-0 text-center">
          <p className="text-[15px] font-semibold leading-snug text-ink">{upper(label)}</p>
          {!now && (
            <Link href={periodHref(v.period, v.today, v.today)} scroll={false} className={cn(textButton, "-my-2")}>
              Voltar para hoje
            </Link>
          )}
        </div>
        <Step href={next <= v.today ? periodHref(v.period, next, v.today) : null} label={STEP[v.period].next} icon={<ChevronRight />} />
      </nav>

      <GlassCard liquid tone={v.profitCents > 0 ? "ok" : "off"} label="Resumo do período">
      <div>
        <p className="text-[13.5px] font-semibold text-fg-2">Sobrou</p>
        <p className={cn("text-[38px] font-bold leading-tight tracking-[-0.04em] tabular-nums [overflow-wrap:anywhere]", v.profitCents < 0 ? "text-danger-deep" : "text-ink")}>{v.profitCents < 0 ? minusOf(-v.profitCents) : money(v.profitCents)}</p>
        {v.profitCents < 0 && <p className="text-[13px] leading-snug text-fg-2">Os gastos passaram do que entrou.</p>}
        <dl className="mt-3 grid gap-2 border-t border-line pt-3">
          <Part label="Recebido" value={money(v.receivedCents)} />
          <Part label="Por fora" value={plusOf(v.incomeCents)} />
          <Part label="Gastos" value={minusOf(v.expenseCents)} />
        </dl>
        {spent.length > 0 && <p className="mt-1.5 text-[12.5px] leading-snug text-fg-2">{spent.map((k) => `${ENTRY_KINDS[k]} ${money(v.byKind[k])}`).join(", ")}</p>}
      </div>
      </GlassCard>

      <DayChart key={`${v.period}-${from}`} view={v} />

      {(network || v.dueCents > 0 || v.toSettle > 0) && <Due view={v} />}

      <div className="grid gap-2">
        <button type="button" onClick={() => start("FUEL")} className={cn(inkButton, "min-h-14! w-full text-[16px]!")}>
          <Plus className="size-5" aria-hidden /> Anotar gasto
        </button>
        <button type="button" onClick={() => start("INCOME")} className={cn(softButton, "w-full")}>
          Anotar ganho por fora
        </button>
      </div>

      <div className={list}>
        <Row href="/motoboy/dinheiro" icon={<Banknote />} title="Dinheiro das entregas" hint={cashCents > 0 ? `${money(cashCents)} com você para levar à loja` : "O que você recebe do cliente e leva à loja"} />
        <Row href="/motoboy/historico" icon={<Bike />} title="Entregas feitas" hint="Mês a mês, de todas as lojas" />
      </div>

      {v.period === "mes" && days.length > 0 && (
        <button type="button" onClick={() => void sendMonthFile(v).then((r) => r === "saved" && toast.success("Planilha baixada."))} className={cn(softButton, "w-full")}>
          <FileDown className="size-4 shrink-0" aria-hidden /> Baixar a planilha do mês
        </button>
      )}

      {days.length === 0 && (
        <Empty icon={<Wallet />} title={`Nada ${v.period === "dia" ? "neste dia" : v.period === "semana" ? "nesta semana" : "neste mês"}.`}>
          <p className="max-w-[320px] text-balance text-[13.5px] leading-snug text-fg-2">
            {network ? "Os ganhos combinados pela rede entram aqui quando você confirma que recebeu. O resto você anota." : "O que a loja paga direto a você, você anota. Se um dia entrar na rede de motoboys, os combinados dela entram aqui sozinhos."}
          </p>
        </Empty>
      )}
      {days.map((day) => (
        <section key={day} aria-labelledby={`dia-${day}`} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          <GroupLabel id={`dia-${day}`}>{dayName(day, v.today)}</GroupLabel>
          <ul className="divide-y divide-line overflow-hidden rounded-[20px] vd">
            {v.lines.filter((l) => l.day === day).map((l) => (
              <li key={`${l.type}-${l.id}`}>
                <Line line={l} onEdit={() => l.type === "ENTRY" && setOpen({ id: l.id, kind: l.kind, cents: l.cents, day: l.day, note: l.note, km: l.km })} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      <p className="flex items-start gap-2 px-1 text-[12.5px] leading-snug text-fg-2">
        <Lock className="mt-px size-3.5 shrink-0" aria-hidden /> Só você vê suas anotações. As lojas não veem.
      </p>

      {open && <EntryWindow start={open} firstDay={v.firstDay} today={v.today} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Step({ href, label, icon }: { href: string | null; label: string; icon: ReactNode }) {
  const cls = "grid size-11 shrink-0 place-items-center rounded-full [&_svg]:size-5";
  return href ? (
    <Link href={href} scroll={false} aria-label={label} className={cn(cls, "press vd text-ink")}>
      {icon}
    </Link>
  ) : (
    <span aria-hidden className={cn(cls, "text-fg-3 opacity-40")}>
      {icon}
    </span>
  );
}

const Part = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
    <dt className="text-fg-2">{label}</dt>
    <dd className="whitespace-nowrap font-semibold tabular-nums text-ink">{value}</dd>
  </div>
);

/** O que falta receber é de hoje, de qualquer data: não muda com o período nem entra no que sobrou */
function Due({ view: v }: { view: EarningsView }) {
  return (
    <section aria-label="Ainda a receber" className={cn(card, "grid grid-cols-[minmax(0,1fr)] gap-2")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">Ainda a receber</h2>
        <p className="whitespace-nowrap text-[18px] font-bold tabular-nums tracking-[-0.02em] text-ink">{money(v.dueCents)}</p>
      </div>
      {v.lateCents > 0 && (
        <div className="flex items-center justify-between gap-3 text-[14px] font-semibold text-coral-deep">
          <span className="inline-flex items-center gap-1.5">
            <CircleAlert className="size-4" aria-hidden /> Atrasado
          </span>
          <span className="whitespace-nowrap tabular-nums">{money(v.lateCents)}</span>
        </div>
      )}
      <p className="text-[12.5px] leading-snug text-fg-2">{v.dueCents > 0 ? "De todos os dias até hoje. Este valor não entra no que sobrou até você confirmar que recebeu." : "Nada a receber de combinados da rede."}</p>
      {v.due.length > 0 && (
        <ul className="-mx-3.5 divide-y divide-line border-y border-line last:-mb-3.5 last:border-b-0 sm:-mx-5 sm:last:-mb-5">
          {v.due.map((d) => (
            <li key={d.id}>
              <DueRow due={d} />
            </li>
          ))}
        </ul>
      )}
      {v.toSettle > 0 && <Note tone="plain">{v.toSettle === 1 ? "1 dia trabalhado ainda está sem a conta fechada com a loja. O valor aparece depois do acerto." : `${v.toSettle} dias trabalhados ainda estão sem a conta fechada com a loja. O valor aparece depois do acerto.`}</Note>}
    </section>
  );
}

const row = "flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-hover active:bg-hover sm:px-5";

function DueRow({ due: d }: { due: DueLine }) {
  return (
    <Link href={dealHref(d.dealId)} className={row}>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <b className="line-clamp-2 min-w-0 text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{d.store}</b>
          {d.late ? <Tag tone="bad">Atrasado</Tag> : d.storeSaysPaid ? <Tag tone="wait">Confirme</Tag> : null}
        </span>
        <span className="text-[13px] leading-snug text-fg-2">{work(d)}</span>
        <span className="text-[13px] leading-snug text-fg">{d.complained ? `Você avisou que ainda não recebeu.${d.storeSaysPaid ? " A loja marcou que pagou." : ""}` : d.storeSaysPaid ? STORE_SAYS_PAID : `Prazo combinado: até ${short(d.dueDay)}`}</span>
      </span>
      <span className="whitespace-nowrap text-[14.5px] font-semibold tabular-nums text-ink">{money(d.cents)}</span>
      <ChevronRight className="-ml-1.5 size-[18px] shrink-0 text-fg-3" aria-hidden />
    </Link>
  );
}

function Line({ line: l, onEdit }: { line: EarningLine; onEdit: () => void }) {
  const plus = l.type === "RECEIVED" || l.kind === "INCOME";
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[17px]" aria-hidden>
        {l.type === "RECEIVED" ? <Wallet /> : ICON[l.kind]}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <b className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{l.type === "RECEIVED" ? l.store : ENTRY_KINDS[l.kind]}</b>
        {l.type === "RECEIVED" ? <span className="text-[13px] leading-snug text-fg-2">{work(l)}. Recebido.</span> : l.note && <span className="text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{l.note}</span>}
      </span>
      <span className={cn("whitespace-nowrap text-[14.5px] font-semibold tabular-nums", plus ? "text-mint-deep" : "text-ink")}>
        {plus ? plusOf(l.cents) : minusOf(l.cents)}
      </span>
      <ChevronRight className="-ml-1.5 size-[18px] shrink-0 text-fg-3" aria-hidden />
    </>
  );
  return l.type === "RECEIVED" ? (
    <Link href={dealHref(l.dealId)} className={row}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onEdit} className={row}>
      {body}
      <span className="sr-only">Editar</span>
    </button>
  );
}
