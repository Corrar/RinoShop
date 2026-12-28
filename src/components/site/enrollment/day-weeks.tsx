"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { dayTitle, stepView, WEEK_HEAD } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import { WEEK, weekSpan } from "./lesson-wish";

export type WeekDay = {
  /** hora da aula embaixo do número: "19:00". Com `on`, a bolinha é cheia; sem, é só um aviso de que o dia já tem aula */
  time?: string;
  /** dá para tocar */
  on?: boolean;
  /** o que o leitor de tela diz depois da data */
  label?: string;
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * As semanas das aulas em um calendário só, de segunda a domingo e sem trocar de mês: mostra as datas prontas e
 * serve para escolher o dia de uma aula. Setas, Home e End andam pelos dias.
 */
export function DayWeeks({ label, from, to, today, info, value = null, onPick, weeks = 6 }: { label: string; from: string; to: string; today: string; info: (day: string) => WeekDay | undefined; value?: string | null; onPick: (day: string) => void; /** quantas semanas antes do "Ver mais" */ weeks?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const goTo = useRef<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const span = weekSpan(from, to);
  const shown = all || span.length <= weeks + 1 ? span : span.slice(0, weeks);
  const days = shown.flat();
  const stop = [cursor, value].find((d) => d && days.includes(d)) ?? days.find((d) => info(d)?.on) ?? days[0];

  useEffect(() => {
    if (!goTo.current) return;
    root.current?.querySelector<HTMLElement>(`[data-day="${goTo.current}"]`)?.focus();
    goTo.current = null;
  }, [cursor]);

  function onKey(e: KeyboardEvent) {
    const at = (e.target as HTMLElement).closest<HTMLElement>("[data-day]")?.dataset.day;
    if (!at || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = days.indexOf(at);
    const row = i - (i % 7);
    const next = e.key === "Home" ? days[row] : e.key === "End" ? days[row + 6] : e.key.startsWith("Arrow") ? stepView(at, e.key) : null;
    if (!next) return;
    e.preventDefault();
    if (next === at || !days.includes(next)) return;
    goTo.current = next;
    setCursor(next);
  }

  return (
    <div ref={root}>
      <div role="grid" aria-label={label} onKeyDown={onKey} className="select-none">
        <div role="row" className="grid grid-cols-7">
          {WEEK.map((d) => (
            <span key={d} role="columnheader" aria-label={WEEK_HEAD[d].long} className="pb-1 text-center text-[12px] font-medium text-fg-2">
              {WEEK_HEAD[d].short}
            </span>
          ))}
        </div>
        {shown.map((w, n) => (
          <div key={w[0]} role="row" className="grid grid-cols-7">
            {w.map((day, i) => {
              const d = info(day);
              const off = !d?.on;
              const lesson = d?.time !== undefined;
              const out = day < from || day > to;
              // o mês aparece onde começa: no primeiro quadrado e no dia 1
              const month = (n === 0 && i === 0) || day.endsWith("-01") ? MONTHS[Number(day.slice(5, 7)) - 1] : null;
              return (
                <div key={day} role="gridcell" aria-selected={day === value} className="grid min-w-0">
                  <button
                    type="button"
                    data-day={day}
                    tabIndex={day === stop ? 0 : -1}
                    aria-disabled={off || undefined}
                    aria-current={day === today ? "date" : undefined}
                    aria-label={[dayTitle(day), day === today && "hoje", d?.label].filter(Boolean).join(", ")}
                    onClick={() => {
                      if (off) return;
                      setCursor(null);
                      onPick(day);
                    }}
                    className={cn("group flex h-[50px] min-w-0 flex-col items-center justify-start gap-px rounded-[12px] pt-0.5 outline-offset-[-2px]", off ? "cursor-default" : "hover:bg-hover")}
                  >
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-full text-[14.5px] leading-none tabular-nums transition-colors motion-reduce:transition-none",
                        day === value ? "bg-ink font-bold text-on-ink" : lesson ? (off ? "bg-coral-soft font-semibold text-coral-deep" : "bg-coral font-bold text-white") : off ? cn("text-fg-3", out ? "opacity-40" : "opacity-60") : "font-semibold text-ink",
                        day === today && day !== value && !lesson && "ring-[1.5px] ring-inset ring-line-2",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    <span aria-hidden className={cn("text-[11px] leading-none tabular-nums", lesson ? "font-semibold text-coral-deep" : "text-fg-3")}>
                      {d?.time ?? month}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {shown.length < span.length && (
        <button type="button" onClick={() => setAll(true)} className="mx-auto flex min-h-11 items-center gap-1 px-3 text-[13.5px] font-semibold text-ink">
          Ver até {Number(to.slice(8))}/{to.slice(5, 7)} <ChevronDown className="size-4 text-fg-2" aria-hidden />
        </button>
      )}
    </div>
  );
}

