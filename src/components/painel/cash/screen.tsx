"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { useAsked } from "@/components/painel/agenda/use-asked";
import { SURFACE } from "@/components/painel/surface";
import { buttonClass } from "@/components/ui/button";
import { localDayKey } from "@/lib/dates";
import { money } from "@/lib/format";
import { afterWindows } from "@/lib/sheet-history";
import { appText, cashDays, cashTotals, dayTitle, entryText, type AppDay, type CashDay, type CashEntry, type CashTotals, type MonthInfo } from "@/lib/store-cash-rules";
import type { CashWords } from "@/lib/store-cash-words";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { EntryWindow } from "./entry-window";
import { monthHref } from "./links";

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Caixa: o que sobrou no mês, o que entrou e saiu em cada dia e um botão para anotar */
export function CashScreen({ month, today, tz, one, entries, app, words }: { month: MonthInfo; today: string; tz: StoreZone; /** pedido, consulta, encomenda… */ one: string; entries: CashEntry[]; app: AppDay[]; words: CashWords }) {
  // "novo" = folha vazia; com a anotação, corrige
  const [open, setOpen] = useState<"novo" | CashEntry | null>(null);
  const days = cashDays(entries, app);
  const here = monthHref(month.month, today);
  useAsked(() => {
    // recarregar ou voltar não abre a folha outra vez
    window.history.replaceState(null, "", here);
    setOpen("novo");
  });
  // anotou num dia de outro mês: a tela vai até ele, senão pareceria que nada foi salvo. Só depois de a folha sair do
  // histórico: um Voltar no meio do caminho cancelaria a ida
  const router = useRouter();
  const next = useRef<string | null>(null);
  useEffect(() => {
    const to = next.current;
    if (open || !to) return;
    next.current = null;
    afterWindows(() => router.push(to, { scroll: false }));
  }, [open, router]);
  // o app fica aberto de um dia para o outro: ao voltar, a tela busca o dia e o mês de agora
  useEffect(() => {
    if (open) return;
    const load = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, [open, router]);
  const saved = (m: string) => {
    if (m !== month.month) next.current = monthHref(m, today);
    setOpen(null);
  };
  const note = (
    <button type="button" onClick={() => setOpen("novo")} className={buttonClass("ink", "lg", "flex-1 font-semibold")}>
      <Plus className="size-[18px]" aria-hidden /> Anotar
    </button>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[38px] sm:leading-[1.05]">Caixa</h1>
        <nav aria-label="Mês" className="glass flex items-center rounded-full p-0.5">
          <Step to={month.prev} today={today} label="Mês anterior">
            <ChevronLeft className="size-5" aria-hidden />
          </Step>
          <p aria-live="polite" className="min-w-[86px] text-center text-[15px] font-semibold text-ink">
            {month.name}
          </p>
          <Step to={month.next} today={today} label="Próximo mês">
            <ChevronRight className="size-5" aria-hidden />
          </Step>
        </nav>
      </header>

      {days.length === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-5 px-6 py-10 text-center")}>
          <p className="max-w-[280px] text-pretty text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink">
            {month.next ? `Nada em ${month.label}.` : `Anote o que entra e o que sai. ${upper(one)} do app entra quando você conclui.`}
          </p>
          <div className="flex w-full max-w-[280px]">{note}</div>
        </section>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-6">
          <section aria-label={`Resumo de ${month.label}`} className={cn(SURFACE, "grid gap-5 p-5 sm:p-6 lg:sticky lg:top-6")}>
            <Totals t={cashTotals(entries, app)} />
            <div className="flex items-center gap-2">
              {note}
              <a href={`/painel/caixa/planilha?mes=${month.month}`} download aria-label={`Baixar ${month.label} em planilha`} title="Baixar em planilha" className="grid size-12 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised">
                <Download className="size-[18px]" aria-hidden />
              </a>
            </div>
          </section>
          <section aria-label="Dia a dia" className={cn(SURFACE, "divide-y divide-line px-5 sm:px-6")}>
            {days.map((d) => (
              <Day key={d.day} d={d} one={one} title={dayTitle(d.day, today)} onOpen={setOpen} />
            ))}
          </section>
        </div>
      )}

      {open && <EntryWindow key={open === "novo" ? "novo" : open.id} entry={open === "novo" ? null : open} today={localDayKey(new Date(), tz)} one={upper(one)} words={words} onClose={() => setOpen(null)} onSaved={saved} />}
    </div>
  );
}

function Step({ to, today, label, children }: { to: string | null; today: string; label: string; children: ReactNode }) {
  const look = "grid size-11 place-items-center rounded-full";
  return to ? (
    <Link href={monthHref(to, today)} scroll={false} aria-label={label} className={cn(look, "text-ink transition-colors hover:bg-hover")}>
      {children}
    </Link>
  ) : (
    <span aria-hidden className={cn(look, "text-fg-3 opacity-40")}>
      {children}
    </span>
  );
}

/** Só um lado no mês: o número grande já é ele, e repetir embaixo não diz nada */
function Totals({ t }: { t: CashTotals }) {
  const both = t.in > 0 && t.out > 0;
  const [label, value] = both ? (t.left < 0 ? ["Faltou", -t.left] : ["Sobrou", t.left]) : t.out > 0 ? ["Saiu", t.out] : ["Entrou", t.in];
  return (
    <div className="@container">
      <p className="text-[14px] font-medium text-fg-2">{label}</p>
      <p className={cn("mt-1 text-[min(44px,12.5cqi)] font-bold leading-none tracking-[-0.04em] tabular-nums", both && t.left < 0 ? "text-danger-deep" : "text-ink")}>{money(value)}</p>
      {both ? (
        <dl className="mt-5 grid grid-cols-2 gap-4">
          <Side label="Entrou" value={t.in} />
          <Side label="Saiu" value={t.out} />
        </dl>
      ) : (
        <p className="mt-2.5 text-[14px] text-fg-3">{t.out > 0 ? "Nada entrou" : "Nenhum gasto anotado"}</p>
      )}
    </div>
  );
}

const Side = ({ label, value }: { label: string; value: number }) => (
  <div className="@container min-w-0">
    <dt className="text-[13px] text-fg-3">{label}</dt>
    <dd className="mt-0.5 text-[min(19px,12cqi)] font-semibold tracking-[-0.02em] text-ink tabular-nums">{money(value)}</dd>
  </div>
);

const row = "-mx-2 flex min-h-11 items-center justify-between gap-4 rounded-[12px] px-2 py-2 text-left text-[15.5px] leading-snug transition-colors hover:bg-hover";

function Day({ d, one, title, onOpen }: { d: CashDay; one: string; title: string; onOpen: (e: CashEntry) => void }) {
  const app = d.app && appText(d.app, one);
  return (
    <section aria-label={title} className="py-3.5">
      <h2 className="mb-0.5 text-[13px] font-medium text-fg-3">{title}</h2>
      <ul className="grid">
        {d.app && app && (
          <li>
            <Link href="/painel/pedidos/historico" className={row}>
              <span className="min-w-0 text-ink">
                {app.text}
                <ChevronRight className="ml-0.5 inline size-4 align-[-3px] text-fg-3" aria-hidden />
                {app.note && <span className="block text-[13px] text-fg-3">{app.note}</span>}
              </span>
              {d.app.total > 0 && <Value kind="IN" cents={d.app.total} />}
            </Link>
          </li>
        )}
        {d.entries.map((e) => (
          <li key={e.id} className="grid">
            <button type="button" onClick={() => onOpen(e)} className={row}>
              <span className="min-w-0 text-ink [overflow-wrap:anywhere]">{entryText(e)}</span>
              <Value kind={e.kind} cents={e.amount} />
              <span className="sr-only">. Corrigir</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const Value = ({ kind, cents }: { kind: CashEntry["kind"]; cents: number }) => (
  <span className={cn("shrink-0 font-semibold tabular-nums", kind === "IN" ? "text-mint-deep" : "text-ink")}>
    <span className="sr-only">{kind === "IN" ? "Entrou" : "Saiu"} </span>
    <span aria-hidden>{kind === "IN" ? "+ " : "− "}</span>
    {money(cents)}
  </span>
);
