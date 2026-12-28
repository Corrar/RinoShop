"use client";

import { useState } from "react";
import { markLessonAction } from "@/app/painel/pedidos/matriculas/actions";
import type { StoreLesson } from "@/lib/enrollments";
import { slotText } from "@/lib/preferred-slot";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { AskWindow } from "../addons/window";
import { lessonStarted, splitLessons } from "./desk";
import { MoveLesson } from "./school-book";

type Mark = "DONE" | "MISSED" | "CANCELLED";
const pill = "h-11 rounded-full border-[1.5px] px-4 text-[14px] font-semibold transition-colors disabled:opacity-60";

/** Uma aula: depois que começa, "Veio" ou "Faltou" (dá para corrigir); antes, um toque troca ou desmarca */
export function LessonRow({ l, now, tz, who }: { l: StoreLesson; now: Date; tz: StoreZone; /** mostra de quem é a aula */ who?: boolean }) {
  const [busy, setBusy] = useState<Mark | null>(null);
  const [asking, setAsking] = useState(false);
  const started = lessonStarted(l, now, tz);
  const when = slotText(l.slot, now, { professional: l.professionalName, tz });
  const mark = async (status: Mark) => {
    if (busy || l.status === status) return;
    setBusy(status);
    await runAction(() => markLessonAction({ lessonId: l.id, status }));
    setBusy(null);
    setAsking(false);
  };
  const answer = (status: "DONE" | "MISSED", text: string) => (
    <button
      type="button"
      aria-pressed={l.status === status}
      aria-label={`${text}: ${l.studentName}, ${when}`}
      disabled={busy !== null}
      onClick={() => mark(status)}
      className={cn(pill, l.status === status ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink")}
    >
      {text}
    </button>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <span className="min-w-0 flex-[1_1_170px] leading-snug">
        {who && <b className="block text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{l.studentName}</b>}
        <span className={cn("block first-letter:uppercase", who ? "text-[13.5px] text-fg-2" : "text-[14px] text-fg")}>{when}</span>
      </span>
      <span className="flex shrink-0 gap-2">
        {started ? (
          <>
            {answer("DONE", "Veio")}
            {answer("MISSED", "Faltou")}
          </>
        ) : (
          <button type="button" aria-label={`${l.inClass ? "Desmarcar" : "Trocar"}: ${l.studentName}, ${when}`} onClick={() => setAsking(true)} className={cn(pill, "border-line-2 text-ink hover:border-ink")}>
            {l.inClass ? "Desmarcar" : "Trocar"}
          </button>
        )}
      </span>
      {asking &&
        (l.inClass ? (
          <AskWindow title="Desmarcar esta aula?" text={`${l.studentName}, ${when}. A aula volta para o aluno, e ele fica sabendo.`} yes="Desmarcar aula" onAnswer={(yes) => (yes ? void mark("CANCELLED") : setAsking(false))} />
        ) : (
          <MoveLesson lesson={l} onClose={() => setAsking(false)} />
        ))}
    </li>
  );
}

/** próximas aulas à mostra; o resto abre com um toque */
const NEXT_SHOWN = 5;

/** Aulas de todos os alunos da aba: primeiro as que faltam marcar, depois as próximas */
export function LessonDesk({ lessons, now, tz }: { lessons: readonly StoreLesson[]; now: Date; tz: StoreZone }) {
  const [all, setAll] = useState(false);
  const { toMark, next } = splitLessons(lessons, now, tz);
  if (!toMark.length && !next.length) return null;
  const shown = all ? next : next.slice(0, NEXT_SHOWN);
  const list = (title: string, items: StoreLesson[], total: number) =>
    items.length > 0 && (
      <div>
        <h3 className="text-[15.5px] font-semibold text-ink">
          {title} <span className="text-[13.5px] font-medium tabular-nums text-fg-3">{total}</span>
        </h3>
        <ul className="mt-1 divide-y divide-line">
          {items.map((l) => (
            <LessonRow key={l.id} l={l} now={now} tz={tz} who />
          ))}
        </ul>
      </div>
    );
  return (
    <section aria-label="Aulas marcadas" className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-[20px] bg-card p-4 ring-1 ring-line sm:p-5">
      {list("Quem veio?", toMark, toMark.length)}
      {list("Próximas aulas", shown, next.length)}
      {shown.length < next.length && (
        <button type="button" onClick={() => setAll(true)} className="h-11 justify-self-center rounded-full border-[1.5px] border-line-2 px-5 text-[14px] font-semibold text-ink transition-colors hover:border-ink">
          Mostrar mais {next.length - shown.length}
        </button>
      )}
    </section>
  );
}
