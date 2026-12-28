"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { WEEK_HEAD } from "@/lib/calendar-grid";
import { DAY_PARTS, type LessonLimits } from "@/lib/lesson-rules";
import { planText } from "@/lib/lesson-plan";
import { cn } from "@/lib/utils";
import { lessonTime } from "@/components/site/store/course-text";
import { dayShort, LessonCalendar, LessonTiles, spanDates, timeOf } from "./lesson-tiles";
import { limitsText, perWeekChoices, planShort, WEEK, whoText, type PlanDraft } from "./lesson-wish";
import { PillSelect } from "./pill-select";
import { LoadFailed, PlanSkeleton, TextButton } from "./step-parts";
import { lessonsOf, type Board } from "./use-planner";

/** dia para onde a troca vai; `old` null = marcar mais uma */
export type Swap = { old: string | null; day: string | null };

/**
 * "Montar minhas aulas": as preferências em toques, as datas prontas no calendário e uma por uma para trocar.
 * Na turma (`inClass`) não há preferência: as datas são as aulas dela.
 */
export function PlanStep({ draft: d, board, busy, failed, limits, inClass, has = false, today, onChange, onSwap, onAsk, onRetry }: {
  draft: PlanDraft;
  board: Board | null;
  busy: boolean;
  failed: string | null;
  limits: LessonLimits;
  inClass: boolean;
  /** já tem aula marcada: o limite da semana conta com ela */
  has?: boolean;
  today: string;
  onChange: (patch: Partial<PlanDraft>) => void;
  onSwap: (s: Swap) => void;
  /** null = não dá para pedir de outro jeito */
  onAsk: (() => void) | null;
  onRetry: () => void;
}) {
  const lessons = lessonsOf(d, board);
  const count = board?.count ?? 0;
  const missing = Math.max(0, count - lessons.length);
  const short = !d.picked && board?.plan?.short ? planShort(board.plan.short) : "";
  const limit = limitsText(limits, count);
  const wished = d.quick.days.length + d.quick.parts.length > 0 || d.pro !== null;
  // nada livre sem preferência nenhuma, para quem já tem aula: quem segura é o limite da escola
  const full = !lessons.length && !wished && has && limit ? `${limit}, contando as que você já marcou.` : "";
  return (
    <>
      {!inClass && board && <Wishes d={d} board={board} limits={limits} onChange={onChange} />}
      {failed && !busy ? (
        <LoadFailed message={failed} onRetry={onRetry} />
      ) : !board ? (
        <PlanSkeleton />
      ) : (
        <section aria-label="Suas aulas" aria-busy={busy} className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 transition-opacity duration-200 motion-reduce:transition-none", busy && "opacity-45")}>
          <div aria-live="polite" className="leading-snug">
            {lessons.length > 0 ? (
              <>
                <p className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{lessons.length === 1 ? `${dayShort(lessons[0].slot)} às ${timeOf(lessons[0].slot)}` : planText(lessons)}</p>
                <p className="mt-0.5 text-[13px] text-fg-2">{[lessons.length > 1 && spanDates(lessons), whoText(lessons), lessonTime(board.minutes)].filter(Boolean).join(" · ")}</p>
              </>
            ) : (
              <p className="text-[15px] font-semibold text-ink">{inClass ? "Esta turma não tem aula nos próximos dias." : wished ? "Nenhum horário livre assim." : "Nenhum horário livre agora."}</p>
            )}
          </div>
          {short && <Note>{full || `${short}${lessons.length ? " O resto você marca depois." : ""}`}</Note>}
          <LessonCalendar lessons={lessons} days={board.days} missing={missing} today={today} onSwap={(old) => onSwap({ old, day: null })} onAdd={(day) => onSwap({ old: null, day })} />
          {(lessons.length > 0 || board.days.length > 0) && <LessonTiles lessons={lessons} missing={missing} onSwap={(old) => onSwap({ old, day: null })} onAdd={() => onSwap({ old: null, day: null })} />}
          {!short && limit && <Note>{full || `${limit}.`}</Note>}
        </section>
      )}
      {onAsk && (board || failed) && (
        <TextButton onClick={onAsk}>{inClass ? "Nenhum dia serve" : "Nenhum horário serve"}</TextButton>
      )}
    </>
  );
}

/** Por que não coube tudo, ou o limite da escola */
function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[13px] leading-snug text-fg-2">
      <Info className="mt-px size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

const chip = (on: boolean) => cn("grid h-10 min-w-0 flex-1 place-items-center rounded-[12px] text-[13px] font-semibold outline-offset-2 transition-[background-color,transform] active:scale-95 motion-reduce:transition-none", on ? "bg-ink text-on-ink" : "bg-sunken text-fg hover:bg-raised");
const flip = (list: number[], n: number) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n]);

/** Dias, período, quantas por semana e professor. Mudar monta tudo de novo */
function Wishes({ d, board, limits, onChange }: { d: PlanDraft; board: Board; limits: LessonLimits; onChange: (patch: Partial<PlanDraft>) => void }) {
  const weekly = perWeekChoices(limits, board.count);
  const set = (quick: PlanDraft["quick"]) => onChange({ quick, picked: null });
  return (
    <section aria-label="Suas preferências" className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <p className="text-[13px] font-medium text-fg sm:text-[14px]">Prefere algum dia ou período?</p>
      <div role="group" aria-label="Dias preferidos" className="flex gap-1.5">
        {WEEK.map((day) => (
          <button key={day} type="button" aria-pressed={d.quick.days.includes(day)} aria-label={WEEK_HEAD[day].long} onClick={() => set({ ...d.quick, days: flip(d.quick.days, day) })} className={cn(chip(d.quick.days.includes(day)), "hit-y relative")}>
            {WEEK_HEAD[day].short}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Período preferido" className="flex gap-1.5">
        {DAY_PARTS.map((p, i) => (
          <button key={p.id} type="button" aria-pressed={d.quick.parts.includes(i)} onClick={() => set({ ...d.quick, parts: flip(d.quick.parts, i) })} className={cn(chip(d.quick.parts.includes(i)), "hit-y relative")}>
            {p.label}
          </button>
        ))}
      </div>
      {(weekly.length > 0 || board.pros.length > 1) && (
        <div className="flex flex-wrap gap-1.5">
          {weekly.length > 0 && (
            <PillSelect label="Aulas por semana" value={String(d.perWeek ?? "")} onChange={(v) => onChange({ perWeek: v ? Number(v) : null, picked: null })} options={[{ value: "", text: "Quantas por semana" }, ...weekly.map((n) => ({ value: String(n), text: `${n} por semana` }))]} />
          )}
          {board.pros.length > 1 && (
            <PillSelect label="Professor" value={d.pro ?? ""} onChange={(v) => onChange({ pro: v || null, picked: null })} options={[{ value: "", text: "Qualquer professor" }, ...board.pros.map((p) => ({ value: p.id, text: `Com ${p.name}` }))]} />
          )}
        </div>
      )}
    </section>
  );
}
