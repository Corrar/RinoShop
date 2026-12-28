"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Moon, Sun, Sunrise } from "lucide-react";
import { fromMinutes } from "@/lib/booking";
import { WEEK_HEAD } from "@/lib/calendar-grid";
import { DAY_PARTS, type Availability } from "@/lib/lesson-rules";
import { cn } from "@/lib/utils";
import { ALL_DAY, cellState, changeRange, toggleCells, WEEK, type Cell } from "./lesson-wish";

const ICONS = [Sunrise, Sun, Moon];
const STEP = 30;
const HOURS = Array.from({ length: (ALL_DAY.end - ALL_DAY.start) / STEP + 1 }, (_, i) => ALL_DAY.start + i * STEP);
const range = (p: { start: number; end: number }) => `das ${fromMinutes(p.start)} às ${fromMinutes(p.end)}`;

/**
 * "Quando você pode?": dia x manhã, tarde e noite, de segunda a domingo. Tocar no nome do dia ou do período marca a
 * coluna ou a linha inteira. Setas, Home e End andam pela grade; Espaço marca.
 */
export function WeekGrid({ label, value, onChange, invalid, describedBy }: { label: string; value: readonly Availability[]; onChange: (a: Availability[]) => void; invalid?: boolean; describedBy?: string }) {
  const root = useRef<HTMLDivElement>(null);
  // linha 0 = nomes dos dias; coluna 0 = nomes dos períodos
  const [at, setAt] = useState<[number, number]>([1, 1]);

  function onKey(e: KeyboardEvent) {
    const move: Partial<Record<string, [number, number]>> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -9], End: [0, 9] };
    const by = move[e.key];
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const r = Math.min(3, Math.max(0, at[0] + by[0]));
    // o canto não tem botão
    const c = Math.min(7, Math.max(r ? 0 : 1, at[1] + by[1]));
    setAt([r, c]);
    root.current?.querySelector<HTMLElement>(`[data-at="${r}-${c}"]`)?.focus();
  }
  const stop = (r: number, c: number) => ({ "data-at": `${r}-${c}`, tabIndex: at[0] === r && at[1] === c ? 0 : -1, onFocus: () => setAt([r, c]) });
  const cells = (list: Cell[]) => onChange(toggleCells(value, list));

  return (
    <div className="@container">
      <div ref={root} role="grid" aria-label={label} aria-describedby={describedBy} aria-multiselectable onKeyDown={onKey} className={cn("grid select-none grid-cols-[minmax(0,1fr)] rounded-[16px] p-1.5 ring-1", invalid ? "ring-danger" : "ring-line-2")}>
        <div role="row" className="grid grid-cols-7 @min-[350px]:grid-cols-[52px_repeat(7,minmax(0,1fr))]">
          <span role="presentation" className="hidden @min-[350px]:block" />
          {WEEK.map((d, i) => (
            <span key={d} role="columnheader" className="grid">
              <button type="button" {...stop(0, i + 1)} aria-label={`${WEEK_HEAD[d].long}, o dia todo`} onClick={() => cells(DAY_PARTS.map((_, p) => [d, p] as const))} className="h-11 rounded-[10px] text-[12px] font-semibold text-fg-2 outline-offset-[-2px] hover:bg-hover">
                {WEEK_HEAD[d].short}
              </button>
            </span>
          ))}
        </div>
        {DAY_PARTS.map((p, r) => {
          const Icon = ICONS[r];
          return (
            <div key={p.id} role="row" className="grid grid-cols-7 @min-[350px]:grid-cols-[52px_repeat(7,minmax(0,1fr))]">
              <span role="rowheader" className="col-span-7 grid @min-[350px]:col-span-1">
                <button type="button" {...stop(r + 1, 0)} aria-label={`${p.label}, todos os dias, ${range(p)}`} onClick={() => cells(WEEK.map((d) => [d, r] as const))} className="hit-y relative flex h-8 items-center gap-1.5 rounded-[10px] px-1 text-[12px] font-medium text-fg-2 outline-offset-[-2px] hover:bg-hover @min-[350px]:h-11 @min-[350px]:flex-col @min-[350px]:justify-center @min-[350px]:gap-0.5 @min-[350px]:px-0">
                  <Icon className="size-4 text-ink" strokeWidth={2} aria-hidden />
                  {p.label}
                </button>
              </span>
              {WEEK.map((d, i) => {
                const state = cellState(value, d, r);
                return (
                  <span key={d} role="gridcell" aria-selected={state !== "off"} className="grid">
                    <button
                      type="button"
                      {...stop(r + 1, i + 1)}
                      aria-pressed={state === "part" ? "mixed" : state === "on"}
                      aria-label={`${WEEK_HEAD[d].long} ${p.text}${state === "part" ? ", só parte do período" : ""}`}
                      onClick={() => cells([[d, r]])}
                      className="group h-11 p-[3px] outline-none"
                    >
                      <span
                        className={cn(
                          "grid size-full place-items-center rounded-[10px] transition-[background-color,transform] duration-150 group-active:scale-90 group-focus-visible:ring-2 group-focus-visible:ring-ink group-focus-visible:ring-offset-1 group-focus-visible:ring-offset-card motion-reduce:transition-none",
                          state === "on" ? "bg-coral text-white" : state === "part" ? "bg-coral-soft text-coral-deep ring-1 ring-inset ring-coral" : "bg-sunken group-hover:bg-raised",
                        )}
                      >
                        {state !== "off" && <Check className="size-4" strokeWidth={3} aria-hidden />}
                      </span>
                    </button>
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** "Só a partir das 19:00": começo e fim de cada faixa marcada */
export function FineTune({ value, onChange }: { value: readonly Availability[]; onChange: (a: Availability[]) => void }) {
  return (
    <details className="group -my-1.5">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-[10px] px-1 text-[13.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
        Ajustar as horas
        <ChevronDown className="size-4 text-fg-2 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <ul className="grid gap-1.5 pb-1">
        {value.map((a, i) => (
          <li key={i} className="flex items-center gap-2 text-[14px] text-fg">
            <b className="w-9 shrink-0 font-semibold text-ink">{WEEK_HEAD[a.day].short}</b>
            <Hour label={`${WEEK_HEAD[a.day].long}, começo`} value={a.start} options={HOURS.filter((h) => h < a.end)} onChange={(start) => onChange(changeRange(value, i, { start }))} />
            <span className="shrink-0">até</span>
            <Hour label={`${WEEK_HEAD[a.day].long}, fim`} value={a.end} options={HOURS.filter((h) => h > a.start)} onChange={(end) => onChange(changeRange(value, i, { end }))} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function Hour({ label, value, options, onChange }: { label: string; value: number; options: number[]; onChange: (m: number) => void }) {
  return (
    <span className="relative min-w-0 max-w-[140px] flex-1">
      <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-full rounded-[12px] border border-line-2 bg-card pl-3.5 text-[16px] tabular-nums text-ink outline-none focus:border-ink">
        {[...new Set([...options, value])].sort((a, b) => a - b).map((h) => (
          <option key={h} value={h}>
            {fromMinutes(h)}
          </option>
        ))}
      </select>
    </span>
  );
}
