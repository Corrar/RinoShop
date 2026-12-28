"use client";

import { useId, useRef, useState } from "react";
import { askMySchool, bookMyLessons, moveMyLesson, planMyLessons, type LessonActionResult } from "@/app/(site)/matricula/[id]/lesson-actions";
import { Sheet } from "@/components/site/store/sheet";
import { toast } from "@/components/ui/toast";
import type { LessonRow, Schedule } from "@/lib/lesson-booking";
import { slotDay } from "@/lib/preferred-slot";
import { reportActionFailure } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { AskStep } from "./ask-step";
import { BackLayer } from "./back-layer";
import { getEnrollDraft, setEnrollDraft, setPlanDraft, useEnrollDraft } from "./enroll-draft";
import { limitsText, quickAvailability, type PlanDraft } from "./lesson-wish";
import { dayShort, timeOf } from "./lesson-tiles";
import { PickTime } from "./pick-time";
import { PlanStep, type Swap } from "./plan-step";
import { MainButton, StepBody, StepFoot, StepHeader } from "./step-parts";
import { choicesOf, lessonsOf, refill, swapLesson, useBoard, wishOf, type Board, type Load } from "./use-planner";

/** O que a folha faz: montar as que faltam, dizer quando pode, ou trocar o horário de uma */
export type LessonTask = { kind: "plan" } | { kind: "ask" } | { kind: "move"; lesson: LessonRow };

const NO_DAYS = "Marque os dias em que você pode.";
const draftId = (id: string) => `aulas:${id}`;

/** Marcar, pedir e trocar aulas de uma matrícula que já existe. O servidor confere tudo de novo */
export function MyLessonsSheet({ id, token, schedule: s, task, open, tz, onClose, onDone }: { id: string; token: string | null; schedule: Schedule; task: LessonTask; open: boolean; tz: StoreZone; onClose: () => void; onDone: () => Promise<void> }) {
  const titleId = useId();
  const key = draftId(id);
  const draft = useEnrollDraft(key);
  const d = draft.plan;
  const [swap, setSwap] = useState<Swap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [askError, setAskError] = useState(false);
  const [sending, setSending] = useState(false);

  const canPlan = task.kind === "plan" && s.whoBooks === "STUDENT";
  const asking = task.kind === "ask" || !canPlan || d.mode === "ask";
  const moving = task.kind === "move" ? task.lesson : null;

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSwap(null);
      setError(null);
      setNotice(null);
      setAskError(false);
    }
  }

  const movingId = moving?.id;
  const load: Load<Board> = async (wish, keep) => {
    const r = await planMyLessons({ id, token, wish, keep, ...(movingId ? { movingId } : {}) });
    return r.ok ? { ok: true, board: { plan: r.mine.plan, days: r.mine.days, pros: r.mine.pros, count: r.mine.toBook, minutes: r.mine.minutes } } : r;
  };
  const wish = wishOf(d);
  const keep = choicesOf(d.picked ?? []);
  const { board, busy, failed, reload } = useBoard(load, open && canPlan ? JSON.stringify([wish, keep, s.lessons.map((l) => l.slot)]) : null, wish, keep);

  const today = slotDay(new Date(), 0, tz);
  const lessons = lessonsOf(d, board);
  // quem já disse quando pode vê o que disse; mexeu, vale o rascunho
  const saved = !d.grid.length && s.availability.length > 0;
  const ask: PlanDraft = saved ? { ...d, grid: s.availability, perWeek: d.perWeek ?? s.perWeek } : d;
  const note = draft.note || (saved ? s.availabilityNote : "");

  const set = (patch: Partial<PlanDraft>) => {
    setNotice(null);
    setError(null);
    setPlanDraft(key, patch);
  };

  const lock = useRef(false);
  /** Grava e fecha. Recusado: o motivo fica na folha, com a escolha no lugar */
  async function save(run: () => Promise<LessonActionResult>, onRefused?: (message: string) => void) {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    setError(null);
    try {
      const r = await run();
      if (r.ok) {
        setEnrollDraft(key, null);
        toast.success(r.message);
        await onDone();
        onClose();
      } else if (onRefused) onRefused(r.message);
      else setError(r.message);
    } catch (e) {
      reportActionFailure(e);
    } finally {
      lock.current = false;
      setSending(false);
    }
  }

  const book = () =>
    save(
      () => bookMyLessons({ id, token, lessons: choicesOf(lessons) }),
      (message) => {
        setError(message);
        void refill(load, wish, lessons)
          .then((fresh) => {
            if (!fresh || JSON.stringify(choicesOf(fresh)) === JSON.stringify(choicesOf(lessons))) return;
            setPlanDraft(key, { picked: fresh.length ? fresh : null });
            setError(null);
            setNotice(`${message.replace(" Escolha outro.", "")} Já ajustamos as datas: confira.`);
            reload();
          })
          // sem rede: o motivo já está na tela
          .catch(() => undefined);
      },
    );
  const send = () => {
    if (!ask.grid.length) return setAskError(true);
    void save(() => askMySchool({ id, token, ask: { availability: ask.grid, perWeek: ask.perWeek, professionalId: ask.pro, note } }));
  };
  const toAsk = () => set({ mode: "ask", ...(d.grid.length || s.availability.length ? {} : { grid: quickAvailability(d.quick) }) });
  const toPlan = () => set({ mode: "plan" });

  const fromPlan = canPlan && asking;
  const back = swap ? () => setSwap(null) : fromPlan ? toPlan : undefined;
  const count = board?.count ?? s.toBook;
  const title = moving ? "Trocar horário" : swap ? (swap.old ? "Trocar a aula" : "Marcar mais uma") : asking ? "Quando você pode?" : count > 1 ? "Montar minhas aulas" : "Marcar aula";
  const total = lessons.length;
  const was = moving?.slot ?? swap?.old;
  const limit = limitsText(s.limits, s.trial?.total ?? 2);

  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId} busy={sending} className="max-sm:h-[92dvh]">
      {open && fromPlan && <BackLayer onBack={toPlan} busy={sending} />}
      {open && swap && <BackLayer key="swap" onBack={() => setSwap(null)} busy={sending} />}
      <StepHeader title={title} titleId={titleId} eyebrow={was ? `Era ${dayShort(was)} às ${timeOf(was)}` : undefined} onBack={back} onClose={onClose} busy={sending} />
      {moving ? (
        <PickTime load={load} old={moving.slot} others={[]} marks={s.lessons.filter((l) => l.status === "BOOKED" && l.id !== moving.id)} pro={moving.professionalId} today={today} limit={limit} canSkip={false} busy={sending} error={error} yes="Trocar para" onPick={(l) => void save(() => moveMyLesson({ id, token, lessonId: moving.id, to: { slot: l.slot, professionalId: l.professionalId } }))} />
      ) : swap ? (
        <PickTime
          load={load}
          old={swap.old}
          day={swap.day}
          others={lessons.filter((l) => l.slot !== swap.old)}
          pro={d.pro}
          today={today}
          limit={limit}
          canSkip={swap.old !== null && total > 1}
          yes={swap.old ? "Trocar para" : "Marcar"}
          onPick={(l) => {
            set({ picked: swapLesson(lessons, swap.old, l) });
            setSwap(null);
          }}
          onSkip={() => {
            set({ picked: swapLesson(lessons, swap.old, null) });
            setSwap(null);
          }}
        />
      ) : asking ? (
        <>
          <StepBody>
            <AskStep
              draft={ask}
              count={s.toBook}
              limits={s.limits}
              pros={board?.pros ?? []}
              note={note}
              error={askError && !ask.grid.length ? NO_DAYS : undefined}
              onChange={(patch) => {
                // a primeira mudança leva junto o que já tinha sido dito
                set({ ...(saved ? { grid: ask.grid, perWeek: ask.perWeek } : {}), ...patch });
                if (saved && !getEnrollDraft(key).note) setEnrollDraft(key, { note: s.availabilityNote });
                setAskError(false);
              }}
              onNote={(v) => {
                if (saved) set({ grid: ask.grid, perWeek: ask.perWeek });
                setEnrollDraft(key, { note: v });
              }}
            />
          </StepBody>
          <StepFoot error={error}>
            <MainButton onClick={send} busy={sending}>
              {sending ? "Enviando…" : "Enviar para a escola"}
            </MainButton>
          </StepFoot>
        </>
      ) : (
        <>
          <StepBody>
            {notice && (
              <p role="alert" className="rounded-[14px] bg-amber-soft px-3.5 py-3 text-[13.5px] leading-snug text-amber-deep">
                {notice}
              </p>
            )}
            <PlanStep draft={d} board={board} busy={busy} failed={failed} limits={s.limits} inClass={s.inClass} has={s.lessons.some((l) => l.status === "BOOKED")} today={today} onChange={set} onSwap={setSwap} onAsk={toAsk} onRetry={reload} />
          </StepBody>
          {board && (total > 0 || busy) && (
            <StepFoot error={error}>
              <MainButton onClick={() => void book()} busy={sending} disabled={busy || !total}>
                {sending ? "Marcando…" : total === 1 ? "Confirmar aula" : `Confirmar ${total} aulas`}
              </MainButton>
            </StepFoot>
          )}
        </>
      )}
    </Sheet>
  );
}
