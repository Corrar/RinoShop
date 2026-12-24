"use client";

import { Copy, Plus, Trash2 } from "lucide-react";
import { WEEKDAYS } from "@/lib/constants";
import type { OpeningHours } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { nextShift } from "./hours-shift";

// Segunda primeiro (como o lojista pensa a semana); domingo por último
const ORDER = [1, 2, 3, 4, 5, 6, 0];

const timeClass =
  "h-10 w-full min-w-0 rounded-[12px] border border-line-2 bg-card px-2 text-[14px] tabular-nums text-ink outline-none focus:border-ink focus:ring-4 focus:ring-ink/[.06] [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:p-0 [&::-webkit-calendar-picker-indicator]:opacity-50";

export function HoursEditor({
  name,
  value,
  onChange,
}: {
  name: string;
  value: OpeningHours;
  onChange: (v: OpeningHours) => void;
}) {
  const setDay = (d: number, slots: [string, string][]) => {
    const next = { ...value };
    if (slots.length) next[String(d)] = slots;
    else delete next[String(d)];
    onChange(next);
  };
  const copyToAll = (d: number) => {
    const slots = value[String(d)] ?? [];
    const next: OpeningHours = {};
    for (const k of ORDER) if (slots.length) next[String(k)] = slots.map((s) => [...s] as [string, string]);
    onChange(next);
  };
  const copyToWeekdays = (d: number) => {
    const slots = value[String(d)] ?? [];
    const next: OpeningHours = { ...value };
    for (const k of [1, 2, 3, 4, 5]) {
      if (slots.length) next[String(k)] = slots.map((s) => [...s] as [string, string]);
      else delete next[String(k)];
    }
    onChange(next);
  };

  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={JSON.stringify(value)} />
      {ORDER.map((d) => {
        const slots = value[String(d)] ?? [];
        const open = slots.length > 0;
        const same = slots.some(([a, b]) => a === b);
        const shift = slots.length < 3 ? nextShift(slots) : null;
        return (
          <div
            key={d}
            className={cn(
              "grid gap-3 rounded-[18px] border-[1.5px] px-3.5 py-3 transition-colors sm:grid-cols-[140px_1fr] sm:items-start",
              open ? "border-line-2 bg-card" : "grid-cols-[minmax(0,1fr)_auto] border-transparent bg-sunken/70",
            )}
          >
            <label className="flex h-10 cursor-pointer items-center gap-3">
              <span className="relative inline-flex shrink-0">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={open}
                  onChange={(e) => setDay(d, e.target.checked ? [["08:00", "18:00"]] : [])}
                />
                <span className="h-6 w-10 rounded-full bg-black/15 transition-colors peer-checked:bg-ink" />
                <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring peer-checked:translate-x-4" />
              </span>
              <span className="text-[14px] font-medium text-ink">{WEEKDAYS[d]}</span>
            </label>

            <div className="grid gap-2">
              {!open && <p className="flex h-10 items-center text-[13.5px] text-fg-3">Fechado</p>}
              {same &&
                (slots.length === 1 ? (
                  <p className="text-[12.5px] font-medium text-mint">Aberto 24 horas (abre e fecha no mesmo horário)</p>
                ) : (
                  <p role="status" className="text-[12.5px] font-medium text-danger">
                    Um dos horários abre e fecha na mesma hora, e isso quer dizer aberto 24 horas. Corrija ou apague esse horário.
                  </p>
                ))}
              {slots.map(([a, b], i) => (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-1.5 sm:max-w-[360px] sm:gap-2"
                >
                  <input
                    type="time"
                    value={a}
                    aria-label={`${WEEKDAYS[d]} abre às`}
                    onChange={(e) => setDay(d, slots.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))}
                    className={timeClass}
                  />
                  <span className="text-xs text-fg-3">até</span>
                  <input
                    type="time"
                    value={b}
                    aria-label={`${WEEKDAYS[d]} fecha às`}
                    onChange={(e) => setDay(d, slots.map((s, j) => (j === i ? [s[0], e.target.value] : s)))}
                    className={timeClass}
                  />
                  <button
                    type="button"
                    onClick={() => setDay(d, slots.filter((_, j) => j !== i))}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-danger"
                    aria-label="Remover horário"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              {open && (
                <div className="-ml-2 flex flex-wrap items-center gap-x-1 gap-y-0.5">
                  {shift && (
                    <button
                      type="button"
                      onClick={() => setDay(d, [...slots, shift].sort((x, y) => x[0].localeCompare(y[0])))}
                      className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold text-ink hover:bg-hover"
                    >
                      <Plus className="size-3.5" /> Intervalo
                    </button>
                  )}
                  {!(same && slots.length === 1) && (
                    <button
                      type="button"
                      onClick={() => setDay(d, [["00:00", "00:00"]])}
                      aria-label={`${WEEKDAYS[d]}: aberto 24 horas`}
                      className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold text-ink hover:bg-hover"
                    >
                      24 horas
                    </button>
                  )}
                  <span className="inline-flex h-8 items-center gap-1 pl-2 text-xs text-fg-3">
                    <Copy className="size-3.5" /> Copiar:
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToAll(d)}
                    aria-label={`Copiar horário de ${WEEKDAYS[d]} para todos os dias`}
                    className="inline-flex h-8 items-center rounded-full px-1.5 text-xs font-semibold text-fg-2 hover:bg-hover hover:text-fg"
                  >
                    todos
                  </button>
                  {d >= 1 && d <= 5 && (
                    <button
                      type="button"
                      onClick={() => copyToWeekdays(d)}
                      aria-label={`Copiar horário de ${WEEKDAYS[d]} para segunda a sexta`}
                      className="inline-flex h-8 items-center rounded-full px-1.5 text-xs font-semibold text-fg-2 hover:bg-hover hover:text-fg"
                    >
                      seg–sex
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
      <p className="text-xs text-fg-3">
        Fecha depois da meia-noite? Coloque, por exemplo, 18:00 até 00:30 — entendemos que vira a madrugada.
      </p>
    </div>
  );
}
