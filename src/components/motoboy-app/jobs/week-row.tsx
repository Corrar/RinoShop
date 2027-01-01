"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { weekAction } from "@/app/(site)/motoboys/actions";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { softButton, upper } from "@/components/motoboy/ui";
import { useAct } from "@/components/motoboy/use-act";
import { cleanWeek, SHIFTS, WEEK_CODES, WEEK_DAYS, weekText } from "@/lib/courier/week";
import { cn } from "@/lib/utils";
import { list, RowBody, rowClass } from "../profile/rows";

/** "Meus dias e horários": uma linha só; a semana abre na janela */
export function WeekRow({ week }: { week: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={list}>
        <button type="button" onClick={() => setOpen(true)} className={rowClass}>
          <RowBody icon={<CalendarClock />} title="Meus dias e horários" hint={upper(weekText(week)) || "Marque quando você costuma trabalhar"} arrow />
        </button>
      </div>
      {open && <WeekSheet week={week} onClose={() => setOpen(false)} />}
    </>
  );
}

export function WeekSheet({ week, onClose }: { week: string[]; onClose: () => void }) {
  const { busy, act } = useAct();
  const [on, setOn] = useState(() => cleanWeek(week));
  const toggle = (c: string) => setOn((v) => (v.includes(c) ? v.filter((x) => x !== c) : [...v, c]));
  return (
    <ActSheet open onClose={onClose} busy={busy} title="Meus dias e horários" foot={<MainButton busy={busy} onClick={() => act(() => weekAction(on), onClose)}>Salvar</MainButton>}>
      <p className="text-[13.5px] leading-snug text-fg-2">
        Você recebe aviso só das vagas que combinam, e as lojas veem quando você costuma trabalhar. Sem nada marcado, você recebe o aviso de todas.
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className="grid grid-cols-[3.25rem_repeat(3,minmax(0,1fr))] gap-1.5 text-center" aria-hidden>
          <span />
          {SHIFTS.map((s) => (
            <span key={s.key} className="text-[11.5px] leading-tight text-fg-2">{s.hours}</span>
          ))}
        </div>
        {WEEK_DAYS.map((d) => (
          <div key={d.day} role="group" aria-label={d.name} className="grid grid-cols-[3.25rem_repeat(3,minmax(0,1fr))] items-center gap-1.5">
            <span className="text-[14px] font-semibold text-ink" aria-hidden>{upper(d.short)}</span>
            {SHIFTS.map((s) => {
              const code = `${d.day}${s.key}`;
              const yes = on.includes(code);
              return (
                <button
                  key={code} type="button" aria-pressed={yes} aria-label={`${d.name}, ${s.name}`} onClick={() => toggle(code)}
                  className={cn("min-h-11 min-w-0 rounded-full border-[1.5px] px-1 text-[13.5px] font-semibold leading-tight text-ink transition-colors", yes ? "vd-tinta border-ink bg-ink text-on-ink!" : "border-transparent bg-sunken hover:bg-raised")}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={cn(softButton, "flex-1")} onClick={() => setOn((v) => cleanWeek([...v, ...WEEK_CODES.filter((c) => c.endsWith("N"))]))}>Todas as noites</button>
        <button type="button" className={cn(softButton, "flex-1")} disabled={!on.length} onClick={() => setOn([])}>Limpar</button>
      </div>
    </ActSheet>
  );
}
