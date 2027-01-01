"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { MonthGrid } from "@/components/agenda/month-grid";
import { blockTime, changeNote, unblockTime } from "@/app/painel/agenda/actions";
import { buttonClass } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { AgendaTone } from "@/lib/agenda-colors";
import { dayName } from "@/lib/calendar-grid";
import type { PeriodPerson } from "@/lib/home/period-agenda";
import type { PeriodDays } from "@/lib/period-days";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { SeeMore } from "../home/day-agenda";
import { Parts, People } from "../home/period-parts";
import { SURFACE } from "../surface";
import { PeriodNoteSheet, type NoteDraft } from "./period-note-sheet";
import { countText } from "./ui";
import { useAsked } from "./use-asked";

/** de quanto em quanto tempo a tela aberta busca quem pediu agora */
const REFRESH_MS = 60_000;
/** os que passaram do dia, à vista */
const BEHIND = 3;
type Open = { day: string; note?: PeriodPerson };

/** A agenda de quem atende sem hora marcada: um dia por vez, em Manhã, Tarde e Noite, com o que foi combinado por fora */
export function PeriodBoard({ days, behind, today, min, max, tone, start }: PeriodDays & { tone: AgendaTone; /** o dia do endereço */ start: string }) {
  const router = useRouter();
  const [day, setDay] = useState(start < min || start > max ? today : start);
  const [view, setView] = useState(day);
  const [month, setMonth] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);

  const count = useMemo(() => new Map(Object.entries(days).map(([d, parts]) => [d, parts.reduce((n, p) => n + p.people.length, 0)])), [days]);
  const parts = days[day] ?? [];
  const next = parts.length ? undefined : Object.keys(days).filter((d) => d > day && d >= today).sort()[0];

  const idle = !open;
  useEffect(() => {
    if (!idle) return;
    const load = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [idle, router]);

  function go(to: string) {
    setDay(to);
    setView(to);
    setMonth(false);
    // o endereço guarda o dia para quem volta do pedido
    window.history.replaceState(window.history.state, "", hrefOf(to, today));
  }
  useAsked(() => {
    window.history.replaceState(null, "", hrefOf(day, today));
    setOpen({ day: day < today ? today : day });
  });

  /** apaga e oferece de volta (o servidor não aceita anotar em dia que passou) */
  async function erase(p: PeriodPerson) {
    const { note } = p;
    if (!note) return;
    setOpen(null);
    try {
      const r = await unblockTime(p.id);
      router.refresh();
      if (!r.ok) return void toast.error("Esta anotação já tinha saído.");
      toast.success("Anotação apagada.", note.day >= today ? { label: "Desfazer", run: () => void write({ ...note, name: p.name }, crypto.randomUUID()) } : undefined);
    } catch (e) {
      reportActionFailure(e);
    }
  }
  /** devolve o erro para a folha mostrar. `old`: a anotação que está sendo corrigida */
  async function write({ name, ...when }: NoteDraft, key: string, old?: PeriodPerson): Promise<string | null> {
    try {
      const r = await (old ? changeNote(old.id, { ...when, note: name }) : blockTime({ ...when, note: name, key }));
      if (!r.ok) return r.message.replace("do bloqueio", "");
      setOpen(null);
      go(when.day);
      router.refresh();
      const { id } = r;
      toast.success(old ? "Anotação mudada." : "Anotado na agenda.", !old && id ? { label: "Desfazer", run: () => void unblockTime(id).then(() => router.refresh(), reportActionFailure) } : undefined);
      return null;
    } catch (e) {
      reportActionFailure(e);
      return "Não deu certo agora. Tente de novo.";
    }
  }

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[38px] sm:leading-[1.05]">Agenda</h1>
        <button type="button" onClick={() => setOpen({ day: day < today ? today : day })} aria-label="Anotar atendimento" className={buttonClass("ink", "sm", "h-11! shrink-0 gap-1! text-[14px] font-semibold!")}>
          <Plus className="size-[18px]" aria-hidden /> Anotar
        </button>
      </header>

      <section className={cn(SURFACE, "overflow-hidden")} aria-label="Agenda">
        <div className="flex min-h-[60px] items-center gap-2 py-2 pl-5 pr-3">
          <h2 className="mr-auto min-w-0 text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">
            <button type="button" onClick={() => setMonth(!month)} aria-expanded={month} className="flex min-h-11 max-w-full items-center gap-1 rounded-[10px] text-left">
              <span aria-live="polite" className="truncate">{dayName(day, today)}</span>
              <span className="sr-only">, {month ? "ver só a semana" : "ver o mês inteiro"}</span>
              <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-fg-2 transition-transform duration-300 motion-reduce:transition-none", month && "rotate-180")} />
            </button>
          </h2>
          {(day !== today || view !== today) && (
            <button type="button" onClick={() => go(today)} className="h-11 shrink-0 rounded-full border-[1.5px] border-line-2 px-4 text-[13px] font-semibold text-ink transition-colors hover:border-ink">
              Hoje
            </button>
          )}
        </div>
        <div className="px-2 pb-2">
          <MonthGrid
            label="Dia da agenda"
            header={month}
            value={day}
            view={view}
            today={today}
            min={min}
            max={max}
            collapsed={!month}
            onPick={go}
            onView={setView}
            dayInfo={(d) => ({ marks: count.get(d) ? [tone] : [], label: countText(count.get(d) ?? 0).toLowerCase() })}
          />
        </div>
        <div className="border-t border-line-2">
          {parts.length ? (
            <Parts list={parts} onNote={(note) => setOpen({ day, note })} />
          ) : (
            <p className="px-5 py-5 text-[15.5px] font-semibold leading-tight text-ink">{day < today ? "Ninguém nesse dia" : "Ninguém marcado"}</p>
          )}
          {next && (
            <button type="button" onClick={() => go(next)} className="flex min-h-14 w-full items-center gap-2 border-t border-line-2 px-5 py-2 text-left transition-colors hover:bg-hover active:bg-hover">
              <span className="grid min-w-0 flex-1 gap-0.5">
                <b className="truncate text-[15px] font-semibold leading-tight text-ink">{dayName(next, today)}</b>
                <span className="text-[13.5px] leading-snug text-fg-2">{countText(count.get(next) ?? 0)}</span>
              </span>
              <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
            </button>
          )}
        </div>
      </section>

      {day === today && behind.length > 0 && (
        <section className={cn(SURFACE, "overflow-hidden pb-1")} aria-labelledby="ficaram">
          <h2 id="ficaram" className="px-5 pb-1 pt-4 text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">
            Falta concluir
          </h2>
          <div className="pl-5">
            <People list={behind.slice(0, BEHIND)} />
            {behind.length > BEHIND && (
              <SeeMore n={behind.length - BEHIND} className="pl-[22px]">
                <People list={behind.slice(BEHIND)} />
              </SeeMore>
            )}
          </div>
        </section>
      )}

      {open && <PeriodNoteSheet day={open.day} today={today} old={open.note} onClose={() => setOpen(null)} onSave={(d, key) => write(d, key, open.note)} onErase={open.note && (() => void erase(open.note!))} />}
    </>
  );
}

const hrefOf = (day: string, today: string) => (day === today ? "/painel/agenda" : `/painel/agenda?dia=${day}`);
