"use client";

import { useState } from "react";
import { markLessonAction } from "@/app/painel/pedidos/matriculas/actions";
import type { BoardLessons, StoreLesson } from "@/lib/enrollments";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { AskWindow } from "../addons/window";
import { shortDay, shortSlot, trialText } from "./desk";
import { MoveLesson } from "./school-book";

/** "2 de 6 aulas", com um traço para cada: cheio = dada, claro = marcada, contorno vermelho = falta */
export function TrialProgress({ lessons: { trial: t, until } }: { lessons: BoardLessons }) {
  if (!t) return null;
  const kind = (i: number) => (i < t.done ? "bg-ink" : i < t.done + t.missed ? "bg-coral" : i < t.done + t.missed + t.booked ? "bg-ink/35" : "bg-raised");
  return (
    <div className="grid gap-1.5">
      <p className="flex flex-wrap items-baseline gap-x-2 text-[14px] leading-snug">
        <b className="font-semibold tabular-nums text-ink">{trialText(t)}</b>
        <span className="text-[13px] text-fg-2">
          {[t.booked && `${t.booked} ${t.booked === 1 ? "marcada" : "marcadas"}`, t.missed && `${t.missed} ${t.missed === 1 ? "falta" : "faltas"}`, until && t.left + t.booked > 0 && `até ${shortDay(until)}`].filter(Boolean).join(" · ")}
        </span>
      </p>
      <span aria-hidden className="flex max-w-[260px] gap-1">
        {Array.from({ length: Math.max(t.total, t.done + t.missed + t.booked) }, (_, i) => (
          <i key={i} className={cn("h-1.5 min-w-0 flex-1 rounded-full", kind(i))} />
        ))}
      </span>
    </div>
  );
}

/** As próximas aulas em pastilhas: tocar troca o horário ou desmarca. Aula dentro da turma só se desmarca */
export function LessonChips({ lessons }: { lessons: readonly StoreLesson[] }) {
  const [open, setOpen] = useState<StoreLesson | null>(null);
  const drop = async (l: StoreLesson) => {
    setOpen(null);
    await runAction(() => markLessonAction({ lessonId: l.id, status: "CANCELLED" }));
  };
  return (
    <>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {lessons.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              aria-label={`${l.inClass ? "Desmarcar" : "Trocar"}: ${shortSlot(l.slot)}${l.professionalName ? `, com ${l.professionalName}` : ""}`}
              onClick={() => setOpen(l)}
              className="grid min-h-[52px] w-full content-center rounded-[14px] bg-sunken px-3 py-1.5 text-left leading-tight transition-colors hover:bg-raised"
            >
              <span className="text-[12.5px] capitalize text-fg-2">{shortDay(l.slot.slice(0, 10))}</span>
              <span className="truncate text-[15px] font-semibold tabular-nums text-ink">
                {l.slot.slice(11)}
                {l.professionalName && <span className="text-[12.5px] font-normal text-fg-2"> {l.professionalName}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open &&
        (open.inClass ? (
          <AskWindow title="Desmarcar esta aula?" text={`${open.studentName}, ${shortSlot(open.slot)}. A aula volta para o aluno, e ele fica sabendo.`} yes="Desmarcar aula" onAnswer={(yes) => (yes ? void drop(open) : setOpen(null))} />
        ) : (
          <MoveLesson lesson={open} onClose={() => setOpen(null)} />
        ))}
    </>
  );
}
