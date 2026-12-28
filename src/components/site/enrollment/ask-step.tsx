"use client";

import { useId } from "react";
import { DEFAULT_RULES, availabilityText, type LessonLimits } from "@/lib/lesson-rules";
import { NOTE_MAX } from "@/lib/lesson-input";
import { cn } from "@/lib/utils";
import { limitsText, perWeekChoices, type PlanDraft } from "./lesson-wish";
import { PillSelect } from "./pill-select";
import { FineTune, WeekGrid } from "./week-grid";

/** "Quando você pode?": a grade da semana, quantas por semana e um recado. A escola responde com os horários */
export function AskStep({ draft: d, count, limits, pros, note, noteMax = NOTE_MAX, error, onChange, onNote }: {
  draft: PlanDraft;
  /** quantas aulas faltam marcar */
  count: number;
  limits: LessonLimits | null;
  pros: { id: string; name: string }[];
  note: string;
  noteMax?: number;
  error?: string;
  onChange: (patch: Partial<PlanDraft>) => void;
  onNote: (v: string) => void;
}) {
  const id = useId();
  const weekly = limits ? perWeekChoices(limits, count) : [];
  const limit = limitsText(limits ?? DEFAULT_RULES, limits ? count : 0);
  return (
    <>
      <section data-field="availability" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <p className="text-[14px] leading-snug text-fg-2">Marque tudo que serve. A escola encontra os horários e avisa você.</p>
        <WeekGrid label="Quando você pode" value={d.grid} onChange={(grid) => onChange({ grid })} invalid={Boolean(error)} describedBy={`${id}-pode`} />
        <p id={`${id}-pode`} aria-live="polite" className={cn("text-[14px] font-semibold leading-snug", error ? "text-danger" : "text-ink")}>
          {error ?? (d.grid.length ? availabilityText(d.grid) : "")}
        </p>
        {d.grid.length > 0 && <FineTune value={d.grid} onChange={(grid) => onChange({ grid })} />}
      </section>
      {weekly.length > 0 && (
        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-2 text-[13px] font-medium text-fg sm:text-[14px]">Quantas por semana?</legend>
          <div className="flex gap-1.5">
            {[...weekly, null].map((n) => {
              const on = d.perWeek === n;
              return (
                <label key={n ?? "any"} className={cn("hit-y relative grid h-10 cursor-pointer place-items-center rounded-[12px] text-[14px] font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ink has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card", n ? "min-w-0 flex-1" : "shrink-0 px-4", on ? "bg-ink text-on-ink" : "bg-sunken text-fg hover:bg-raised")}>
                  <input type="radio" name={`${id}-semana`} checked={on} onChange={() => onChange({ perWeek: n })} className="sr-only" />
                  {n ?? "Tanto faz"}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {limit && <p className="-mt-1.5 text-[13px] leading-snug text-fg-2">{limit}.</p>}
      {pros.length > 1 && (
        <div className="flex">
          <PillSelect label="Professor" value={d.pro ?? ""} onChange={(v) => onChange({ pro: v || null })} options={[{ value: "", text: "Qualquer professor" }, ...pros.map((p) => ({ value: p.id, text: `Com ${p.name}` }))]} />
        </div>
      )}
      <div data-field="note">
        <label htmlFor={`${id}-recado`} className="mb-1.5 block text-[13px] font-medium text-fg sm:text-[14px]">
          Recado <span className="font-normal text-fg-2">(opcional)</span>
        </label>
        <textarea
          id={`${id}-recado`}
          value={note}
          onChange={(e) => onNote(e.target.value)}
          rows={2}
          maxLength={noteMax}
          placeholder="Ex.: quinta só depois das 19h30"
          className="block w-full min-w-0 resize-none rounded-[14px] border border-line-2 bg-card px-3.5 py-3 text-[16px] leading-snug text-ink outline-none transition-[border-color,box-shadow] placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06]"
        />
      </div>
    </>
  );
}
