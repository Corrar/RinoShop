"use client";

import { useEffect, useRef, useState } from "react";
import { dayTitle, partsOfDay } from "@/lib/calendar-grid";
import type { PlannedLesson } from "@/lib/lesson-plan";
import { cn } from "@/lib/utils";
import { reducedMotion } from "@/components/site/cart/fly-to-cart";
import { DayWeeks } from "./day-weeks";
import { dayShort, timeOf } from "./lesson-tiles";
import { PillSelect } from "./pill-select";
import { LoadFailed, MainButton, PlanSkeleton, StepBody, StepFoot, TextButton } from "./step-parts";
import { choicesOf, useBoard, type Board, type Load } from "./use-planner";

/**
 * Escolher o dia e a hora de UMA aula: para trocar (`old`) ou marcar mais uma. Só aparece o que cabe, somando as
 * outras (`others`). Quem grava é quem chama.
 */
export function PickTime<T extends Board>({ load, old, others, marks = others, day: startDay = null, pro: startPro, today, limit, canSkip, busy, error, yes, onPick, onSkip }: {
  load: Load<T>;
  old: string | null;
  others: readonly PlannedLesson[];
  /** aulas para mostrar no calendário */
  marks?: readonly { slot: string }[];
  day?: string | null;
  pro: string | null;
  today: string;
  /** "Até 2 aulas por semana": por que alguns dias não aparecem livres */
  limit: string;
  /** "Deixar para marcar depois" */
  canSkip: boolean;
  busy?: boolean;
  error?: string | null;
  /** "Trocar para" ou "Marcar" */
  yes: string;
  onPick: (l: PlannedLesson) => void;
  onSkip?: () => void;
}) {
  const [pro, setPro] = useState(startPro);
  const [day, setDay] = useState<string | null>(startDay);
  const [time, setTime] = useState<string | null>(null);
  const keep = choicesOf(others);
  const { board, busy: loading, failed, reload } = useBoard(load, JSON.stringify([keep, pro]), { availability: [], perWeek: null, professionalId: pro }, keep);
  const days = (board?.days ?? []).map((d) => ({ ...d, times: d.times.filter((t) => `${d.day}|${t}` !== old) })).filter((d) => d.times.length);
  const on = days.find((d) => d.day === day) ?? null;
  // um horário só no dia (aula da turma): o dia já basta
  const at = on ? (on.times.length === 1 ? on.times[0] : on.times.includes(time ?? "") ? time : null) : null;
  const slot = on && at ? `${on.day}|${at}` : null;
  // o calendário ocupa a folha no celular: traz os horários para a vista
  const hours = useRef<HTMLDivElement>(null);
  const chosen = on?.day ?? null;
  useEffect(() => {
    if (chosen) hours.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "nearest" });
  }, [chosen]);
  const name = board?.pros.find((p) => p.id === pro)?.name ?? null;
  return (
    <>
      <StepBody>
        {failed && !loading ? (
          <LoadFailed message={failed} onRetry={reload} />
        ) : !board ? (
          <PlanSkeleton />
        ) : (
          <div aria-busy={loading} className={cn("grid grid-cols-[minmax(0,1fr)] gap-4 transition-opacity motion-reduce:transition-none", loading && "opacity-45")}>
            {board.pros.length > 1 && (
              <div className="flex">
                <PillSelect label="Professor" value={pro ?? ""} onChange={(v) => setPro(v || null)} options={[{ value: "", text: "Qualquer professor" }, ...board.pros.map((p) => ({ value: p.id, text: `Com ${p.name}` }))]} />
              </div>
            )}
            {days.length ? (
              <DayWeeks
                label="Dia da aula"
                from={today}
                to={days[days.length - 1].day}
                today={today}
                value={on?.day ?? null}
                info={(d) => {
                  const free = days.find((x) => x.day === d);
                  if (free) return { on: true, label: free.times.length === 1 ? `livre às ${free.times[0]}` : `${free.times.length} horários livres` };
                  const mine = marks.find((l) => l.slot.startsWith(d));
                  return mine ? { time: timeOf(mine.slot), label: "já tem aula sua" } : undefined;
                }}
                onPick={(d) => {
                  setDay(d);
                  setTime(null);
                }}
              />
            ) : (
              <p className="text-[14px] leading-snug text-fg-2">Nenhum outro horário livre{pro ? " com esta pessoa" : ""} nos próximos dias.</p>
            )}
            {limit && !on && <p className="text-[13px] leading-snug text-fg-2">{limit}.</p>}
            {on && (
              <div ref={hours} role="radiogroup" aria-label={`Horário da aula, ${dayTitle(on.day)}`} className="grid scroll-mb-4 grid-cols-[minmax(0,1fr)] gap-3">
                <p aria-hidden className="text-[15px] font-semibold text-ink">
                  {dayTitle(on.day)}
                </p>
                {partsOfDay(on.times).map((p) => (
                  <div key={p.id} role="presentation">
                    <p className="mb-1.5 text-[12.5px] font-medium text-fg-2">{p.label}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {p.times.map((t) => (
                        <button key={t} type="button" role="radio" aria-checked={at === t} onClick={() => setTime(t)} className={cn("h-11 rounded-[12px] text-[14px] font-semibold tabular-nums transition-[background-color,transform] active:scale-95 motion-reduce:transition-none", at === t ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-raised")}>
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {canSkip && onSkip && <TextButton onClick={onSkip}>Deixar para marcar depois</TextButton>}
          </div>
        )}
      </StepBody>
      <StepFoot error={error}>
        <MainButton disabled={!slot || loading} busy={busy} onClick={() => slot && board && onPick({ slot, minutes: board.minutes, professionalId: pro, professionalName: name })}>
          {slot ? `${yes} ${dayShort(slot).toLowerCase()} às ${timeOf(slot)}` : on ? "Escolha a hora" : "Escolha o dia"}
        </MainButton>
      </StepFoot>
    </>
  );
}
