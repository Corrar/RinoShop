"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { Check, ChevronRight, Hourglass, Pencil } from "lucide-react";
import { cancelMyLesson } from "@/app/(site)/matricula/[id]/actions";
import { pickMyOffers } from "@/app/(site)/matricula/[id]/lesson-actions";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { LESSON_STATUS_LABEL, monthUseText } from "@/lib/enrollment";
import type { LessonRow, Schedule } from "@/lib/lesson-booking";
import { availabilityText, type TrialUse } from "@/lib/lesson-rules";
import { slotText } from "@/lib/preferred-slot";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { lessonTime } from "../store/course-text";
import { ConfirmSheet } from "./confirm-sheet";
import { cancelRuleText, capital, splitLessons } from "./enroll-text";
import { MyLessonsSheet, type LessonTask } from "./my-lessons-sheet";
import { MainButton, TextButton } from "./step-parts";

const PAST_SHOWN = 12;
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "Suas aulas": quantas foram, a próxima em destaque, as outras, as opções da escola e o que falta marcar */
export function LessonsCard({ id, token, schedule: s, tz, gone, waiting, onChange }: { id: string; token: string | null; schedule: Schedule; tz: StoreZone; /** a escola saiu do app */ gone: boolean; /** pedido ainda sem resposta: as aulas esperam a escola */ waiting: boolean; onChange: () => Promise<void> }) {
  const [task, setTask] = useState<LessonTask>({ kind: "plan" });
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<{ lesson: LessonRow; open: boolean } | null>(null);
  const [drop, setDrop] = useState<{ lesson: LessonRow; open: boolean } | null>(null);
  const [pending, start] = useTransition();
  const { next, past } = splitLessons(s.lessons, new Date(), tz);
  const [first, ...rest] = next;
  const go = (t: LessonTask) => {
    setTask(t);
    setOpen(true);
    setMenu((m) => m && { ...m, open: false });
  };
  const askDrop = (lesson: LessonRow) => {
    setMenu((m) => m && { ...m, open: false });
    setDrop({ lesson, open: true });
  };

  const cancel = (l: LessonRow) =>
    start(async () => {
      await runAction(() => cancelMyLesson(id, token, l.id));
      // recusado (o prazo passou com a tela aberta): mostra o que vale agora
      await onChange();
      setDrop((d) => d && { ...d, open: false });
    });

  const live = !gone;
  const asked = live && s.askedAt !== null && !s.offers.length;
  const canBook = live && s.toBook > 0 && !asked && !s.offers.length && !waiting;
  const student = s.whoBooks === "STUDENT";
  const back = s.trial ? "Ela volta para você marcar outro dia." : "Ela volta para o seu pacote do mês.";

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[20px] bg-card p-3.5 ring-1 ring-line sm:p-5" aria-label="Suas aulas">
      {s.trial ? (
        <TrialProgress use={s.trial} until={s.until} />
      ) : (
        <div>
          <h2 className="text-[16px] font-semibold text-ink sm:text-[17px]">Suas aulas</h2>
          <ul className="mt-2 grid gap-2.5" aria-live="polite">
            {s.months.map((m) => (
              <li key={m.month}>
                <p className="text-[13.5px] tabular-nums text-fg sm:text-[14px]">{monthUseText(m)}</p>
                <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunken">
                  <span className="block h-full rounded-full bg-mint transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.min(100, (m.used / Math.max(1, m.used + m.left)) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {live && s.offers.length > 0 && <Offers id={id} token={token} schedule={s} tz={tz} onChange={onChange} onNone={() => go({ kind: "ask" })} />}

      {first && (
        <div className="rounded-[16px] bg-mint-soft p-3">
          <div className="flex items-center gap-3">
            <DateTile slot={first.slot} big />
            <LessonText l={first} tz={tz} eyebrow={waiting ? "Pedida" : "Próxima aula"} />
          </div>
          {live && (first.canMove || first.canCancel) && (
            <div className="mt-3 flex gap-2">
              {first.canMove && (
                <button type="button" onClick={() => go({ kind: "move", lesson: first })} className="press min-h-11 flex-1 rounded-full bg-card px-4 text-[14px] font-semibold text-ink">
                  Trocar horário
                </button>
              )}
              {first.canCancel && (
                <button type="button" onClick={() => askDrop(first)} className="press min-h-11 flex-1 rounded-full px-4 text-[14px] font-semibold text-ink ring-1 ring-inset ring-line-2">
                  Desmarcar
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {rest.length > 0 && (
        <ul className="divide-y divide-line" aria-label="Outras aulas marcadas">
          {rest.map((l) => {
            const can = live && (l.canMove || l.canCancel);
            const inner = (
              <>
                <DateTile slot={l.slot} />
                <LessonText l={l} tz={tz} />
                {can && <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />}
              </>
            );
            return (
              <li key={l.id}>
                {can ? (
                  <button type="button" onClick={() => setMenu({ lesson: l, open: true })} className="flex min-h-[58px] w-full items-center gap-3 py-2 text-left">
                    {inner}
                  </button>
                ) : (
                  <div className="flex min-h-[58px] items-center gap-3 py-2">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!first && !asked && !s.offers.length && !canBook && live && s.trial === null && <p className="text-[13.5px] text-fg-2 sm:text-[14px]">Nenhuma aula marcada.</p>}
      {first && live && !waiting && !(first.canMove || first.canCancel) && <p className="-mt-1.5 text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">{cancelRuleText(s.changeHours)}</p>}

      {asked && (
        <div className="rounded-[16px] bg-amber-soft p-3 leading-snug">
          <div className="flex items-center gap-2.5">
            <Hourglass className="size-[18px] shrink-0 text-amber-deep" aria-hidden />
            <p className="min-w-0 flex-1 text-[14.5px] font-semibold text-ink">A escola vai marcar</p>
            <button type="button" aria-label="Alterar quando você pode" onClick={() => go({ kind: "ask" })} className="hit press relative inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3 text-[13px] font-semibold text-ink">
              <Pencil className="size-3.5" aria-hidden /> Alterar
            </button>
          </div>
          <p className="mt-1.5 text-[13px] text-fg [overflow-wrap:anywhere]">Você pode: {availabilityText(s.availability)}</p>
          {s.schoolReminded && <p className="mt-0.5 text-[13px] text-fg-2">Já lembramos a escola.</p>}
        </div>
      )}

      {canBook && (
        <div className="grid gap-1">
          <MainButton onClick={() => go({ kind: student ? "plan" : "ask" })}>{!student ? "Dizer quando posso" : s.toBook > 1 ? (next.length ? `Marcar as ${s.toBook} que faltam` : "Montar minhas aulas") : "Marcar aula"}</MainButton>
        </div>
      )}

      {past.length > 0 && (
        <details className="group -mb-1.5">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-[13px] font-semibold text-fg-2 [&::-webkit-details-marker]:hidden">
            Aulas que já passaram ({past.length})
            <ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {past.slice(0, PAST_SHOWN).map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2.5">
                <LessonText l={l} tz={tz} />
                {l.status !== "BOOKED" && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold", l.status === "DONE" ? "bg-mint-soft text-mint-deep" : "bg-sunken text-fg-2")}>{LESSON_STATUS_LABEL[l.status]}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <MyLessonsSheet key={task.kind === "move" ? task.lesson.id : "aulas"} id={id} token={token} schedule={s} task={task} open={open} tz={tz} onClose={() => setOpen(false)} onDone={onChange} />
      {menu && (
        <LessonMenu lesson={menu.lesson} open={menu.open} tz={tz} onClose={() => setMenu({ ...menu, open: false })}>
          {menu.lesson.canMove && <MainButton onClick={() => go({ kind: "move", lesson: menu.lesson })}>Trocar horário</MainButton>}
          {menu.lesson.canCancel && (
            <button type="button" onClick={() => askDrop(menu.lesson)} className="press min-h-12 w-full rounded-full bg-sunken px-5 text-[15px] font-semibold text-ink hover:bg-raised">
              Desmarcar
            </button>
          )}
        </LessonMenu>
      )}
      {drop && (
        <ConfirmSheet
          open={drop.open}
          title="Desmarcar aula"
          text={`${capital(slotText(drop.lesson.slot, new Date(), { tz }))}. ${back}`}
          yes="Desmarcar"
          pending={pending}
          onYes={() => cancel(drop.lesson)}
          onClose={() => setDrop({ ...drop, open: false })}
        />
      )}
    </section>
  );
}

/** "2 de 6 aulas", um pedaço da barra por aula: feita, marcada, falta */
function TrialProgress({ use: t, until }: { use: TrialUse; until: string | null }) {
  const one = t.total === 1;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-semibold tabular-nums text-ink sm:text-[17px]">{one ? "Aula experimental" : `${t.done} de ${t.total} aulas`}</h2>
        {until && t.left + t.booked > 0 && (
          <span className="shrink-0 text-[13px] tabular-nums text-fg-2">
            Use até {until.slice(8)}/{until.slice(5, 7)}
          </span>
        )}
      </div>
      {!one && (
        <div role="img" aria-label={[`${t.done} de ${t.total} aulas feitas`, t.booked && `${t.booked} ${t.booked === 1 ? "marcada" : "marcadas"}`, t.missed && `${t.missed} ${t.missed === 1 ? "falta" : "faltas"}`, t.left && `${t.left} para marcar`].filter(Boolean).join(", ")} className="mt-2 flex gap-1">
          {Array.from({ length: t.total }, (_, i) => (
            <span key={i} className={cn("h-2 min-w-0 flex-1 rounded-full", i < t.done ? "bg-mint" : i < t.done + t.missed ? "bg-line-2" : i < t.done + t.missed + t.booked ? "bg-mint/35" : "bg-sunken")} />
          ))}
        </div>
      )}
    </div>
  );
}

function DateTile({ slot, big }: { slot: string; big?: boolean }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 content-center justify-items-center rounded-[12px] leading-none", big ? "size-[52px] bg-card" : "size-[42px] bg-sunken")}>
      <span className="text-[11px] font-medium text-fg-2">{MONTHS[Number(slot.slice(5, 7)) - 1]}</span>
      <b className={cn("mt-0.5 font-semibold tabular-nums text-ink", big ? "text-[20px]" : "text-[16px]")}>{Number(slot.slice(8, 10))}</b>
    </span>
  );
}

function LessonText({ l, tz, eyebrow }: { l: LessonRow; tz: StoreZone; eyebrow?: string }) {
  return (
    <span className="min-w-0 flex-1 leading-snug">
      {eyebrow && <span className="block text-[12.5px] font-semibold text-mint-deep">{eyebrow}</span>}
      <span className={cn("block font-semibold tabular-nums text-ink", eyebrow ? "text-[15.5px]" : "text-[14px] sm:text-[14.5px]")}>{capital(slotText(l.slot, new Date(), { tz }))}</span>
      <span className="block text-[12.5px] text-fg-2 [overflow-wrap:anywhere] sm:text-[13px]">
        {l.professionalName ? `com ${l.professionalName} · ` : ""}
        {lessonTime(l.minutes)}
      </span>
    </span>
  );
}

function LessonMenu({ lesson, open, tz, onClose, children }: { lesson: LessonRow; open: boolean; tz: StoreZone; onClose: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={id} size="sm">
      <SheetHeader title={capital(slotText(lesson.slot, new Date(), { tz }))} titleId={id} onClose={onClose} />
      <div className="grid gap-2 px-4 pb-5 pt-4 sm:px-5">{children}</div>
    </Sheet>
  );
}

/** Os horários que a escola mandou: toca nos que servem e confirma */
function Offers({ id, token, schedule: s, tz, onChange, onNone }: { id: string; token: string | null; schedule: Schedule; tz: StoreZone; onChange: () => Promise<void>; onNone: () => void }) {
  // a escola pode oferecer depois do prazo: conta o que falta, e não o que dá para marcar sozinho
  const max = Math.max(1, Math.min(s.trial ? s.trial.left : s.toBook, s.offers.length));
  // um horário só já vem escolhido: é confirmar ou dizer que não serve
  const [picked, setPicked] = useState<string[]>(() => (s.offers.length === 1 ? [s.offers[0].slot] : []));
  const [busy, setBusy] = useState(false);
  // a escola mudou as opções com a tela aberta: a que saiu deixa de valer
  const on = picked.filter((x) => s.offers.some((o) => o.slot === x));
  const flip = (slot: string) => setPicked(on.includes(slot) ? on.filter((x) => x !== slot) : max === 1 ? [slot] : on.length < max ? [...on, slot] : on);
  async function confirm() {
    if (busy || !on.length) return;
    setBusy(true);
    await runAction(() => pickMyOffers({ id, token, slots: on }));
    await onChange();
    setBusy(false);
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 rounded-[16px] p-3 ring-2 ring-inset ring-coral">
      <p className="text-[15px] font-semibold leading-snug text-ink">
        A escola mandou {s.offers.length === 1 ? "um horário" : "estes horários"}
        <span className="block text-[13px] font-normal text-fg-2">{max > 1 ? `Escolha até ${max}.` : s.offers.length > 1 ? "Escolha um." : "Serve para você?"}</span>
      </p>
      <ul className="grid gap-2" role={max === 1 ? "radiogroup" : "group"} aria-label="Horários da escola">
        {s.offers.map((o) => {
          const yes = on.includes(o.slot);
          const full = !yes && max > 1 && on.length >= max;
          return (
            <li key={o.slot} role="presentation">
              <button
                type="button"
                role={max === 1 ? "radio" : "checkbox"}
                aria-checked={yes}
                aria-disabled={full || undefined}
                onClick={() => flip(o.slot)}
                className={cn("press flex min-h-[54px] w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left", yes ? "bg-coral-soft" : "bg-bone", full && "opacity-50")}
              >
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="block text-[14.5px] font-semibold tabular-nums text-ink">{capital(slotText(o.slot, new Date(), { tz }))}</span>
                  {o.professionalName && <span className="block text-[12.5px] text-fg-2">com {o.professionalName}</span>}
                </span>
                <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center", max === 1 ? "rounded-full" : "rounded-[7px]", yes ? "bg-coral text-white" : "bg-card ring-1 ring-inset ring-line-2")}>
                  {yes && <Check className="size-3.5" strokeWidth={3.2} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <MainButton onClick={() => void confirm()} disabled={!on.length} busy={busy}>
        {on.length > 1 ? `Confirmar ${on.length} aulas` : on.length ? "Confirmar aula" : "Escolha o horário"}
      </MainButton>
      <TextButton onClick={onNone}>Nenhum serve</TextButton>
    </div>
  );
}
