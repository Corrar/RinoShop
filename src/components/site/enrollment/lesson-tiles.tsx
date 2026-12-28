"use client";

import { ArrowLeftRight, Plus } from "lucide-react";
import { diffDays, weekdayOf } from "@/lib/calendar-grid";
import type { DayTimes } from "@/lib/lesson-choices";
import type { PlannedLesson } from "@/lib/lesson-plan";
import { cn } from "@/lib/utils";
import { DayWeeks } from "./day-weeks";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** "Ter, 29/12" */
export const dayShort = (slot: string) => `${DAYS[weekdayOf(slot.slice(0, 10))]}, ${slot.slice(8, 10)}/${slot.slice(5, 7)}`;
export const timeOf = (slot: string) => slot.slice(11);

/** As datas prontas no calendário. Tocar numa aula troca; tocar num dia livre marca mais uma, se falta */
export function LessonCalendar({ lessons, days, missing, today, onSwap, onAdd }: { lessons: readonly PlannedLesson[]; days: readonly DayTimes[]; missing: number; today: string; onSwap: (slot: string) => void; onAdd: (day: string) => void }) {
  if (!lessons.length) return null;
  const by = new Map<string, PlannedLesson[]>();
  for (const l of lessons) by.set(l.slot.slice(0, 10), [...(by.get(l.slot.slice(0, 10)) ?? []), l]);
  const free = new Set(missing > 0 ? days.filter((d) => d.times.length).map((d) => d.day) : []);
  const first = lessons[0].slot.slice(0, 10);
  const last = lessons[lessons.length - 1].slot.slice(0, 10);
  // falta marcar: mostra também a semana seguinte, onde pode caber
  const end = missing > 0 ? (days.filter((d) => d.times.length && diffDays(last, d.day) <= 14).at(-1)?.day ?? last) : last;
  return (
    <DayWeeks
      label="Datas das aulas"
      from={first}
      to={end > last ? end : last}
      today={today}
      weeks={8}
      info={(day) => {
        const mine = by.get(day);
        if (mine) return { on: true, time: timeOf(mine[0].slot), label: `aula às ${mine.map((l) => timeOf(l.slot)).join(" e ")}, trocar` };
        return free.has(day) ? { on: true, label: "livre, marcar mais uma" } : undefined;
      }}
      onPick={(day) => {
        const mine = by.get(day);
        if (mine) onSwap(mine[0].slot);
        else onAdd(day);
      }}
    />
  );
}

/** Uma aula por quadrado, duas por linha: tocar troca */
export function LessonTiles({ lessons, missing, onSwap, onAdd }: { lessons: readonly PlannedLesson[]; missing: number; onSwap: (slot: string) => void; onAdd: () => void }) {
  return (
    <ul className="grid grid-cols-2 gap-2" aria-label="Aulas escolhidas">
      {lessons.map((l) => (
        <li key={l.slot} className="grid min-w-0">
          <button type="button" onClick={() => onSwap(l.slot)} className="press flex min-h-[54px] min-w-0 items-center gap-2 rounded-[14px] bg-bone px-3 py-2 text-left">
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[14px] font-semibold tabular-nums text-ink">{dayShort(l.slot)}</span>
              <span className="mt-0.5 block truncate text-[12.5px] tabular-nums text-fg-2">
                {timeOf(l.slot)}
                {l.professionalName && ` · ${l.professionalName}`}
              </span>
            </span>
            <span className="sr-only">, trocar</span>
            <ArrowLeftRight className="size-4 shrink-0 text-fg-3" aria-hidden />
          </button>
        </li>
      ))}
      {missing > 0 && (
        <li className={cn("grid min-w-0", !lessons.length && "col-span-2")}>
          <button type="button" onClick={onAdd} className="press flex min-h-[54px] items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-line-2 px-3 text-[13.5px] font-semibold text-ink">
            <Plus className="size-4 shrink-0" aria-hidden /> Escolher horário
          </button>
        </li>
      )}
    </ul>
  );
}

/** "29/12 a 14/01" */
export function spanDates(lessons: readonly { slot: string }[]): string {
  if (!lessons.length) return "";
  const dm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
  const [a, b] = [dm(lessons[0].slot), dm(lessons[lessons.length - 1].slot)];
  return a === b ? a : `${a} a ${b}`;
}
