"use client";

import { useState, useSyncExternalStore } from "react";
import { ChevronRight, Plus, Users } from "lucide-react";
import { TagPill } from "@/app/(site)/perfil/parts";
import { classStarts } from "@/components/site/store/course-text";
import type { AgendaItem } from "@/lib/agenda-blocks";
import type { PanelClass } from "@/lib/courses-server";
import type { ClassNotice } from "@/lib/lesson-pilot";
import { cn } from "@/lib/utils";
import { Conflicts } from "../lessons/conflicts";
import { seatsUsed, waitingText } from "./class-form";
import { ClassSheet } from "./class-sheet";
import { NoticesWindow } from "./notices";

const never = () => () => {};

/** Turmas do curso, na tela de editar. A lista vem do servidor e troca com a resposta de cada ação */
export function CourseClasses({ productId, initial, today, startOpen = false, pros = [] }: { /** professores da agenda */ pros?: readonly { id: string; name: string }[]; productId: string; initial: PanelClass[]; /** "AAAA-MM-DD" no relógio da escola */ today: string; /** curso recém-criado: já abre a folha da primeira turma */ startOpen?: boolean }) {
  const [list, setList] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setList(initial);
  }
  // a turma mudou de horário e estes alunos não têm aviso ligado: a escola chama cada um
  const [notices, setNotices] = useState<ClassNotice[]>([]);
  // aulas e atendimentos que o professor já tinha no horário da turma
  const [conflicts, setConflicts] = useState<AgendaItem[]>([]);
  const [sheet, setSheet] = useState<PanelClass | "new" | null>(startOpen && !initial.length ? "new" : null);
  // a folha vai para o corpo da página, que não existe no servidor
  const ready = useSyncExternalStore(never, () => true, () => false);

  return (
    <section id="turmas" aria-labelledby="turmas-titulo" className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-1 rounded-[24px] bg-card p-4 shadow-float">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id="turmas-titulo" className="text-[18px] font-semibold tracking-[-0.01em] text-ink">
          Turmas {list.length > 0 && <span className="text-[14px] font-medium tabular-nums text-fg-3">{list.length}</span>}
        </h2>
        {list.length > 0 && (
          <button type="button" onClick={() => setSheet("new")} className="inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60">
            <Plus className="size-4" aria-hidden /> Nova turma
          </button>
        )}
      </div>
      {list.length ? (
        <ul className="divide-y divide-line">
          {list.map((c) => (
            <li key={c.id}>
              <Row c={c} today={today} onOpen={() => setSheet(c)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-1 px-2 pb-3 pt-1 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-sunken text-ink">
            <Users className="size-5" aria-hidden />
          </span>
          <p className="mt-1.5 text-[15.5px] font-semibold text-ink">Crie a primeira turma</p>
          <p className="max-w-[340px] text-[13.5px] leading-snug text-fg-2">Sem turma, ninguém consegue pedir matrícula neste curso.</p>
          <button type="button" onClick={() => setSheet("new")} className="mt-3 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90">
            <Plus className="size-[18px]" aria-hidden /> Nova turma
          </button>
        </div>
      )}
      {ready && sheet && <ClassSheet productId={productId} klass={sheet === "new" ? null : sheet} pros={pros} onClose={() => setSheet(null)} onChange={(classes, tell, hit) => (setList(classes), setNotices(tell), setConflicts(hit))} />}
      {notices.length > 0 && !sheet && <NoticesWindow notices={notices} onClose={() => setNotices([])} />}
      {conflicts.length > 0 && !notices.length && !sheet && <Conflicts items={conflicts} onClose={() => setConflicts([])} />}
    </section>
  );
}

function Row({ c, today, onOpen }: { c: PanelClass; today: string; onOpen: () => void }) {
  const full = c.taken >= c.seats;
  const starts = classStarts(c.startsOn, today);
  return (
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-3 py-3 text-left">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <b className={cn("text-[15.5px] font-semibold leading-snug [overflow-wrap:anywhere]", c.open ? "text-ink" : "text-fg-2")}>{c.name}</b>
          {!c.open && (
            <TagPill size="sm" muted>
              Fechada
            </TagPill>
          )}
        </span>
        <span className="text-[13.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{[c.when, c.teacher, starts].filter(Boolean).join(" · ")}</span>
        <span className="mt-1.5 flex items-center gap-2.5">
          <span aria-hidden className="h-1.5 w-12 shrink-0 overflow-hidden min-[380px]:w-20 rounded-full bg-raised">
            <span className={cn("block h-full rounded-full", full ? "bg-coral" : "bg-ink")} style={{ width: `${Math.min(100, Math.round((c.taken / c.seats) * 100))}%` }} />
          </span>
          <span className="text-[13px] font-medium tabular-nums text-fg">
            {seatsUsed(c)}
            {c.waiting > 0 && <span className="text-coral-deep"> · {waitingText(c)}</span>}
          </span>
        </span>
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
    </button>
  );
}
