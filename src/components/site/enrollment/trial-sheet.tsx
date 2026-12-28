"use client";

import { useId, useState } from "react";
import { Check, MoonStar, Pencil } from "lucide-react";
import { planTrialLessons, sendTrial } from "@/app/(site)/loja/[slug]/course-actions";
import { trialCount } from "@/components/site/store/course-text";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import type { MenuProduct } from "@/components/site/store/types";
import { track } from "@/components/site/track";
import { useStorePage } from "@/components/site/cart/cart-context";
import type { ClassView } from "@/lib/courses-server";
import { ENROLL_NOTE_MAX } from "@/lib/enrollment";
import type { TrialPlan } from "@/lib/lesson-booking";
import { planText, type PlannedLesson } from "@/lib/lesson-plan";
import { availabilityText } from "@/lib/lesson-rules";
import { slotDay } from "@/lib/preferred-slot";
import { phone } from "@/lib/format";
import { cn, phoneDigits } from "@/lib/utils";
import { AskStep } from "./ask-step";
import { BackLayer } from "./back-layer";
import { setPlanDraft } from "./enroll-draft";
import { EnrollPersonFields } from "./enroll-fields";
import { enrollClosedText, knownPerson } from "./enroll-form";
import { EnrollSent } from "./enroll-sent";
import { dayShort, spanDates, timeOf } from "./lesson-tiles";
import { limitsText, quickAvailability } from "./lesson-wish";
import { PickTime } from "./pick-time";
import { PlanStep, type Swap } from "./plan-step";
import { LoadFailed, MainButton, PlanSkeleton, StepBody, StepFoot, StepHeader } from "./step-parts";
import { useEnrollSend } from "./use-enroll-send";
import { choicesOf, lessonsOf, refill, swapLesson, useBoard, wishOf, type Board, type Load } from "./use-planner";

type TrialBoard = Board & { trial: TrialPlan };
type View = { id: "swap"; swap: Swap } | { id: "person" } | null;

const NO_DAYS = "Marque os dias em que você pode.";

/**
 * Pedir a experimental: o app já traz as datas prontas ("Montar minhas aulas"), ou a pessoa diz quando pode e a escola
 * marca. Os dados ficam para o fim. O que foi escolhido fica guardado na aba.
 */
export function TrialSheet({ product: p, classId: startClass, open, onClose, onLeave }: { product: MenuProduct; /** a turma escolhida na tela do curso */ classId: string | null; open: boolean; onClose: () => void; onLeave: () => void }) {
  const { productsById } = useStorePage();
  const titleId = useId();
  const { body, ...f } = useEnrollSend({ kind: "TRIAL", product: p, open });
  const { store, draft, values, sent } = f;
  const d = draft.plan;
  const [view, setView] = useState<View>(null);
  const [askError, setAskError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const offer = (productsById.get(p.id) ?? p).course;
  const course = offer?.course;
  const inClass = course?.trialInClass ?? false;
  const classes = (offer?.classes ?? []).filter((k) => k.open && k.seatsLeft > 0);
  const klass = inClass ? (classes.find((k) => k.id === (d.classId ?? startClass)) ?? (classes.length === 1 ? classes[0] : null)) : null;
  const classId = klass?.id ?? null;

  // abrir de novo recomeça na escolha das aulas, com o que ficou guardado
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setView(null);
      setNotice(null);
      setAskError(false);
      setEditing(false);
    }
  }

  const load: Load<TrialBoard> = async (wish, keep) => {
    const r = await planTrialLessons({ slug: store.slug, productId: p.id, classId, wish, keep });
    return r.ok ? { ok: true, board: { trial: r.trial, plan: r.trial.plan, days: r.trial.days, pros: r.trial.pros, count: r.trial.count, minutes: r.trial.minutes } } : r;
  };
  const wish = wishOf(d);
  const keep = choicesOf(d.picked ?? []);
  const needsClass = inClass && !classId;
  const { board, busy, failed, reload } = useBoard(load, open && !sent && !needsClass ? JSON.stringify([classId, wish, keep]) : null, wish, keep);

  if (!course) return null;
  const today = slotDay(new Date(), 0, store.tz);
  const count = board?.trial.count ?? course.trialLessons;
  const canPlan = needsClass || !board || board.trial.plan !== null;
  const asking = !canPlan || (d.mode === "ask" && !needsClass);
  const lessons = asking ? [] : lessonsOf(d, board);
  const set = (patch: Parameters<typeof setPlanDraft>[1]) => {
    setNotice(null);
    f.setFailure(null);
    setPlanDraft(p.id, patch);
  };
  const toAsk = () => {
    setAskError(false);
    // o que já foi marcado nas preferências vem pronto na grade
    set({ mode: "ask", ...(d.grid.length ? {} : { grid: quickAvailability(d.quick) }) });
  };
  const toPlan = () => set({ mode: "plan" });
  const known = knownPerson(draft, f.customer) && !editing && !Object.values(f.errors).some(Boolean);

  function swapTo(old: string | null, next: PlannedLesson | null) {
    set({ picked: swapLesson(lessons, old, next) });
    setView(null);
  }

  function next() {
    if (asking && !d.grid.length) return setAskError(true);
    setAskError(false);
    setView({ id: "person" });
  }

  const submit = () =>
    f.submit({
      target: {
        storeId: store.id,
        productId: p.id,
        classId,
        waitlist: false,
        trial: { lessons: choicesOf(lessons), availability: asking ? d.grid : wish.availability, perWeek: d.perWeek, professionalId: d.pro },
      },
      send: sendTrial,
      extra: { seen: board?.trial.seen },
      classText: klass ? `${klass.name} · ${klass.when}` : "",
      slotText: planText(lessons),
      what: count > 1 ? "aulas experimentais" : "aula experimental",
      done: (status) => ({
        sent: { trial: { count: lessons.length, when: asking ? availabilityText(d.grid) : planText(lessons), asked: asking } },
        toast: status === "CONFIRMED" ? (lessons.length > 1 ? `${lessons.length} aulas confirmadas.` : "Aula confirmada.") : `Pedido enviado para ${store.name}.`,
      }),
      onRefused: (r) => {
        if (r.errors && Object.keys(r.errors).some((k) => k === "studentName" || k === "guardianName" || k === "phone" || k === "note")) return false;
        if (asking || !lessons.length) return false;
        // um horário foi ocupado, ou a regra mudou: volta às datas, com o que ainda cabe já no lugar
        void refill(load, wish, lessons).then((fresh) => {
          const same = fresh && !r.changed && JSON.stringify(choicesOf(fresh)) === JSON.stringify(choicesOf(lessons));
          if (!fresh || same) return f.setFailure(r.message);
          setPlanDraft(p.id, { picked: fresh.length ? fresh : null });
          setNotice(`${r.message.replace(" Escolha outro.", "")} Já ajustamos as datas: confira.`);
          setView(null);
          reload();
        }, () => f.setFailure(r.message)); // sem rede: o motivo fica na tela
        return true;
      },
    });

  const swap = view?.id === "swap" ? view.swap : null;
  const person = view?.id === "person";
  const back = view ? () => setView(null) : asking && canPlan ? toPlan : undefined;
  const title = sent ? (sent.status === "CONFIRMED" ? "Tudo certo!" : "Pedido enviado!") : swap ? (swap.old ? "Trocar a aula" : "Marcar mais uma") : person ? "Seus dados" : asking ? "Quando você pode?" : count > 1 ? "Montar minhas aulas" : "Marcar minha aula";
  const total = lessons.length;

  return (
    <Sheet open={open} onClose={onClose} labelledBy={titleId} busy={f.locked} className={sent ? undefined : "max-sm:h-[92dvh]"}>
      {open && !sent && asking && canPlan && <BackLayer onBack={toPlan} busy={f.locked} />}
      {open && !sent && view && <BackLayer key={view.id} onBack={() => setView(null)} busy={f.locked} />}
      {sent ? <SheetHeader title={title} titleId={titleId} eyebrow={store.name} onClose={onClose} /> : <StepHeader title={title} titleId={titleId} eyebrow={swap?.old ? `Era ${dayShort(swap.old)} às ${timeOf(swap.old)}` : view ? undefined : `${trialCount(count)} · ${p.name}`} onBack={back} onClose={onClose} busy={f.locked} />}
      {sent ? (
        <EnrollSent sent={sent} storeName={store.name} onNavigate={onLeave} onWhatsApp={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "enroll" })} />
      ) : swap ? (
        <PickTime
          load={load}
          old={swap.old}
          day={swap.day}
          others={lessons.filter((l) => l.slot !== swap.old)}
          pro={lessons.find((l) => l.slot === swap.old)?.professionalId === d.pro ? d.pro : null}
          today={today}
          limit={board ? limitsText(board.trial.limits, count) : ""}
          canSkip={swap.old !== null && total > 1}
          yes={swap.old ? "Trocar para" : "Marcar"}
          onPick={(l) => swapTo(swap.old, l)}
          onSkip={() => swapTo(swap.old, null)}
        />
      ) : person ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div ref={body} className="contents">
            <StepBody>
              <fieldset disabled={f.sending} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
                <Picked title={asking ? availabilityText(d.grid) : planText(lessons)} text={asking ? "A escola marca nestes horários." : [spanDates(lessons), "Grátis"].filter(Boolean).join(" · ")} onEdit={() => setView(null)} />
                {enrollClosedText(store) && asking && (
                  <p className="flex items-start gap-2.5 rounded-[14px] bg-sunken p-3 text-[13px] leading-snug text-fg">
                    <MoonStar className="mt-px size-4 shrink-0 text-fg-2" aria-hidden />
                    <span>{enrollClosedText(store)}</span>
                  </p>
                )}
                {known ? (
                  <div className="flex items-center gap-3 rounded-[16px] px-4 py-3 ring-1 ring-line-2">
                    <div className="min-w-0 flex-1 leading-snug">
                      <p className="text-[14.5px] font-semibold text-ink [overflow-wrap:anywhere]">{values.studentName}</p>
                      <p className="text-[13px] tabular-nums text-fg-2">{phone(phoneDigits(values.phone))}</p>
                    </div>
                    <EditButton label="Alterar meus dados" onClick={() => setEditing(true)} />
                  </div>
                ) : (
                  <EnrollPersonFields values={values} errors={f.errors} onChange={f.change} onMinor={f.onMinor} noNote={asking} />
                )}
                <p className="text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">Só a escola vê estes dados. A aula experimental é grátis.</p>
              </fieldset>
            </StepBody>
          </div>
          <StepFoot error={f.failure} href={f.failure?.endsWith("Veja em Pedidos.") ? "/pedidos" : undefined}>
            <MainButton type="submit" busy={f.sending}>
              <span aria-live="polite">{f.sending ? "Enviando…" : asking ? "Enviar para a escola" : total > 1 ? `Confirmar ${total} aulas` : "Confirmar aula"}</span>
            </MainButton>
          </StepFoot>
        </form>
      ) : (
        <>
          <StepBody>
            {notice && (
              <p role="alert" className="rounded-[14px] bg-amber-soft px-3.5 py-3 text-[13.5px] leading-snug text-amber-deep">
                {notice}
              </p>
            )}
            {inClass && !asking && classes.length > 1 && <ClassPick classes={classes} value={classId} onPick={(id) => set({ classId: id, picked: null })} />}
            {inClass && !classes.length ? (
              <p className="rounded-[14px] bg-bone px-4 py-3 text-[14px] leading-snug text-fg">Nenhuma turma tem lugar para a experimental agora.</p>
            ) : needsClass ? null : asking ? (
              board ? (
                <AskStep
                  draft={d}
                  count={count}
                  limits={board.trial.limits}
                  pros={board.pros}
                  note={draft.note}
                  noteMax={ENROLL_NOTE_MAX}
                  error={askError && !d.grid.length ? NO_DAYS : undefined}
                  onChange={(patch) => {
                    set(patch);
                    if (patch.grid) setAskError(false);
                  }}
                  onNote={(v) => f.change("note", v)}
                />
              ) : failed ? (
                <LoadFailed message={failed} onRetry={reload} />
              ) : (
                <PlanSkeleton />
              )
            ) : (
              <PlanStep draft={d} board={board} busy={busy} failed={failed} limits={board?.trial.limits ?? EMPTY_LIMITS} inClass={inClass} today={today} onChange={set} onSwap={(s) => setView({ id: "swap", swap: s })} onAsk={toAsk} onRetry={reload} />
            )}
          </StepBody>
          {!needsClass && !(inClass && !classes.length) && (asking ? board : board && (total > 0 || busy)) && (
            <StepFoot>
              <MainButton onClick={next} disabled={!asking && (busy || !total)}>
                {asking ? "Continuar" : total === 1 ? "Continuar com 1 aula" : `Continuar com ${total} aulas`}
              </MainButton>
            </StepFoot>
          )}
        </>
      )}
    </Sheet>
  );
}

const EMPTY_LIMITS = { perWeek: null, perDay: null, restDays: 0, gapMin: 0, proPerDay: null, trialsPerWeek: null, leadHours: 0, daysAhead: 30 } satisfies TrialPlan["limits"];

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="hit press relative inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-sunken px-3.5 text-[13px] font-semibold text-ink hover:bg-raised">
      <Pencil className="size-3.5" aria-hidden /> Alterar
    </button>
  );
}

/** O que foi escolhido, no alto dos dados */
function Picked({ title, text, onEdit }: { title: string; text: string; onEdit: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-mint-soft px-4 py-3">
      <div className="min-w-0 flex-1 leading-snug">
        <p className="text-[14.5px] font-semibold text-ink [overflow-wrap:anywhere]">{title}</p>
        <p className="text-[13px] text-fg-2">{text}</p>
      </div>
      <button type="button" aria-label="Alterar as aulas" onClick={onEdit} className="hit press relative inline-flex min-h-9 shrink-0 items-center rounded-full bg-card px-3.5 text-[13px] font-semibold text-ink">
        Alterar
      </button>
    </div>
  );
}

/** Em qual turma: uma por linha, com dia e hora */
function ClassPick({ classes, value, onPick }: { classes: readonly ClassView[]; value: string | null; onPick: (id: string) => void }) {
  const name = useId();
  return (
    <fieldset className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <legend className="mb-2 text-[13px] font-medium text-fg sm:text-[14px]">Em qual turma?</legend>
      {classes.map((k) => {
        const on = k.id === value;
        return (
          <label key={k.id} className={cn("flex min-h-[54px] cursor-pointer items-center gap-3 rounded-[14px] px-3.5 py-2 has-focus-visible:ring-2 has-focus-visible:ring-ink", on ? "ring-2 ring-inset ring-coral" : "ring-1 ring-inset ring-line-2")}>
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block text-[14px] font-semibold text-ink [overflow-wrap:anywhere]">{k.name}</span>
              <span className="block text-[12.5px] text-fg-2 [overflow-wrap:anywhere]">{k.when}</span>
            </span>
            <input type="radio" name={name} checked={on} onChange={() => onPick(k.id)} className="sr-only" />
            <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full", on ? "bg-coral text-white" : "ring-1 ring-inset ring-line-2")}>
              {on && <Check className="size-3.5" strokeWidth={3.2} />}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
