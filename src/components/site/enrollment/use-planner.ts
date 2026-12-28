"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DayTimes } from "@/lib/lesson-choices";
import type { LessonWish } from "@/lib/lesson-input";
import type { LessonChoice, LessonPlan, PlannedLesson } from "@/lib/lesson-plan";
import { failureMessage, isNewVersionError, reloadForNewVersion } from "@/lib/safe-action";
import { bySlot, quickAvailability, type PlanDraft } from "./lesson-wish";

/** O que as duas telas de montar usam, na experimental por pedir e na matrícula que já existe */
export type Board = { plan: LessonPlan | null; days: DayTimes[]; pros: { id: string; name: string }[]; /** quantas aulas no total, contando as escolhidas */ count: number; minutes: number };
export type Load<T extends Board> = (wish: LessonWish, keep: LessonChoice[]) => Promise<{ ok: true; board: T } | { ok: false; message: string }>;

/** tocar em vários dias seguidos vira uma busca só */
const PAUSE_MS = 220;

export const wishOf = (d: PlanDraft): LessonWish => ({ availability: quickAvailability(d.quick), perWeek: d.perWeek, professionalId: d.pro });
export const choicesOf = (lessons: readonly PlannedLesson[]): LessonChoice[] => lessons.map(({ slot, professionalId }) => ({ slot, professionalId }));

/**
 * Busca a sugestão e os horários. `key` muda = busca de novo; a resposta anterior fica na tela enquanto a nova não
 * chega (`busy`). key null = não busca.
 */
export function useBoard<T extends Board>(load: Load<T>, key: string | null, wish: LessonWish, keep: LessonChoice[] = []) {
  const [got, setGot] = useState<{ key: string | null; board: T | null; failed: string | null }>({ key: null, board: null, failed: null });
  const [again, setAgain] = useState(0);
  const now = useRef({ load, wish, keep });
  useEffect(() => {
    now.current = { load, wish, keep };
  });
  const first = useRef(true);
  useEffect(() => {
    if (key === null) return;
    let alive = true;
    const timer = window.setTimeout(
      () => {
        first.current = false;
        now.current
          .load(now.current.wish, now.current.keep)
          .then((r) => alive && setGot((g) => (r.ok ? { key, board: r.board, failed: null } : { key, board: g.board, failed: r.message })))
          .catch((e: unknown) => {
            if (!alive) return;
            if (isNewVersionError(e)) reloadForNewVersion();
            setGot((g) => ({ key, board: g.board, failed: failureMessage(e) }));
          });
      },
      first.current ? 0 : PAUSE_MS,
    );
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [key, again]);
  const reload = useCallback(() => {
    setGot((g) => ({ ...g, key: null, failed: null }));
    setAgain((n) => n + 1);
  }, []);
  return { board: got.board, busy: key !== null && got.key !== key, failed: got.key === key ? got.failed : null, reload };
}

/** As aulas que valem: as trocadas à mão ou a sugestão */
export const lessonsOf = (d: PlanDraft, board: Board | null): PlannedLesson[] => d.picked ?? board?.plan?.lessons ?? [];

/** Troca a aula `old` (null = mais uma) por `next` (null = tira) */
export const swapLesson = (list: readonly PlannedLesson[], old: string | null, next: PlannedLesson | null): PlannedLesson[] =>
  [...list.filter((l) => l.slot !== old && l.slot !== next?.slot), ...(next ? [next] : [])].sort(bySlot);

/** Um horário foi ocupado no meio: ficam as escolhidas que ainda cabem, e o app põe outras no lugar das que saíram */
export async function refill<T extends Board>(load: Load<T>, wish: LessonWish, picked: readonly PlannedLesson[]): Promise<PlannedLesson[] | null> {
  // por professor: a mesma hora pode estar livre só com outro
  const free = new Set<string>();
  for (const pro of new Set(picked.map((l) => l.professionalId))) {
    const open = await load({ ...wish, availability: [], professionalId: pro }, []);
    if (!open.ok) return null;
    for (const d of open.board.days) for (const t of d.times) free.add(`${pro}|${d.day}|${t}`);
  }
  const kept = picked.filter((l) => free.has(`${l.professionalId}|${l.slot}`));
  const rest = await load(wish, choicesOf(kept));
  // o mesmo tanto de aulas: a que ele deixou para depois não volta sozinha
  return rest.ok ? [...kept, ...(rest.board.plan?.lessons ?? []).slice(0, picked.length - kept.length)].sort(bySlot) : null;
}
