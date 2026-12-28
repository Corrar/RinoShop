"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarClock, Loader2, Plus, RotateCw, Sparkles } from "lucide-react";
import { confirmLessonsAction, suggestAction } from "@/app/painel/pedidos/matriculas/lesson-actions";
import { toast } from "@/components/ui/toast";
import type { BoardEnrollment } from "@/lib/enrollments";
import type { ChoiceProblem, Suggestion } from "@/lib/lesson-booking";
import { planText, type LessonChoice, type PlannedLesson } from "@/lib/lesson-plan";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { confirmText, replaceChoice, shortDay, shortSlot } from "./desk";
import { OffersWindow } from "./offers";
import { PickTime } from "./pick-time";
import { useSchoolBook } from "./school-book";

const choice = (l: PlannedLesson): LessonChoice => ({ slot: l.slot, professionalId: l.professionalId });
const sorted = (list: PlannedLesson[]) => [...list].sort((a, b) => a.slot.localeCompare(b.slot));
export const planButton =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-center text-[14px] font-semibold leading-tight transition-[opacity,background-color,border-color] disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0";

/** A sugestão, guardando as aulas que já estavam na lista (texto = não deu) */
async function build(enrollmentId: string, keep: PlannedLesson[] = []): Promise<Suggestion | string> {
  try {
    const r = await suggestAction({ enrollmentId, keep: keep.map(choice) });
    return r.ok ? r.suggestion : r.message;
  } catch (err) {
    reportActionFailure(err);
    return "Não deu para montar as aulas.";
  }
}

/** Só busca quando o cartão chega perto da tela: com vinte pedidos, os de baixo esperam a vez */
function useNear() {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver((list) => list.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "300px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [near]);
  return { box, near };
}

/**
 * A sugestão pronta: datas, professor e o que não coube. O caso comum é um toque em "Confirmar as 6"; cada aula
 * se troca tocando nela. Horário ocupado no meio do caminho é refeito aqui mesmo, sem perder as outras.
 */
export function PlanPanel({ e, onMessage, onDone, children }: { e: BoardEnrollment; /** conversa pronta para o WhatsApp do cartão */ onMessage?: (text: string) => void; onDone?: () => void; /** os outros botões do cartão, na mesma linha */ children?: ReactNode }) {
  const { box, near } = useNear();
  const [data, setData] = useState<Suggestion | null>(null);
  const [failed, setFailed] = useState("");
  const [list, setList] = useState<PlannedLesson[]>([]);
  const [changed, setChanged] = useState<string[]>([]);
  const [open, setOpen] = useState<{ slot: string | null } | null>(null);
  const [offering, setOffering] = useState(false);
  const { busy, send, ask } = useSchoolBook();
  const say = useRef(onMessage);
  useEffect(() => {
    say.current = onMessage;
  });

  // o pedido mudou (o aluno disse outros horários): a sugestão antiga não vale mais
  const version = `${e.askedAt}|${e.lessons?.toBook}|${e.offersAt}`;
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!near) return;
    let live = true;
    void build(e.id).then((s) => {
      if (!live) return;
      if (typeof s === "string") return setFailed(s);
      setFailed("");
      setData(s);
      setList(s.plan.lessons);
      setChanged([]);
      say.current?.(s.message);
    });
    return () => {
      live = false;
    };
  }, [near, e.id, version, again]);

  /** o servidor recusou uma ou mais: tira essas, completa com outras e mostra o que trocou */
  async function heal(bad: ChoiceProblem[]) {
    const gone = new Set(bad.map((p) => p.slot));
    const kept = list.filter((l) => !gone.has(l.slot));
    const s = await build(e.id, kept);
    if (typeof s === "string") return toast.error("Um dos horários foi ocupado. Tente de novo.");
    const next = sorted([...kept, ...s.plan.lessons.filter((l) => !kept.some((k) => k.slot === l.slot))]).slice(0, data?.toBook ?? list.length);
    // o que faltou desta vez conta só o pedaço refeito: a frase do total é outra
    const left = (data?.toBook ?? next.length) - next.length;
    setData((d) => (d ? { ...d, plan: { ...d.plan, short: s.plan.short && { ...s.plan.short, text: left === 1 ? "Falta 1 aula sem horário." : `Faltam ${left} aulas sem horário.` }, skipped: [] } } : s));
    setList(next);
    setChanged(next.filter((l) => !kept.includes(l)).map((l) => l.slot));
    toast.error(`${shortSlot(bad[0].slot)}: ${bad[0].issues.find((i) => i.hard)?.text ?? "ocupado"} Já montei outro.`);
  }
  async function confirm() {
    const r = await send((force) => confirmLessonsAction({ enrollmentId: e.id, lessons: list.map(choice), force, askedAt: e.askedAt }));
    if (r === true) onDone?.();
    else if (r) await heal(r);
  }

  if (failed && !data)
    return (
      <div ref={box} className="mt-3 grid gap-3">
      <div className="flex items-center gap-3 rounded-[16px] bg-sunken px-3.5 py-2.5 text-[13.5px] leading-snug text-fg">
        <span className="min-w-0 flex-1">{failed}</span>
        <button
          type="button"
          aria-label="Tentar de novo"
          onClick={() => {
            setFailed("");
            setAgain((n) => n + 1);
          }}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-raised"
        >
          <RotateCw className="size-[18px]" aria-hidden />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    );
  if (!data)
    return (
      <div ref={box} className="mt-3 grid gap-3">
        <div role="status" className="grid h-[164px] place-items-center rounded-[18px] bg-sunken text-fg-2">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          <span className="sr-only">Montando as aulas</span>
        </div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    );

  const { plan, toBook } = data;
  const pros = [...new Set(list.map((l) => l.professionalName).filter(Boolean))];
  const missing = toBook - list.length;
  return (
    <div ref={box} className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
      <section aria-label="Aulas sugeridas" className="grid grid-cols-[minmax(0,1fr)] gap-2.5 rounded-[18px] bg-sunken p-3">
        <p className="flex items-start gap-2 px-0.5 text-[14.5px] font-semibold leading-snug text-ink">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-fg-2" aria-hidden />
          <span className="min-w-0">
            {list.length ? planText(list) : "Nenhum horário encontrado"}
            {pros.length === 1 && <span className="font-normal text-fg-2"> · com {pros[0]}</span>}
          </span>
        </p>
        <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {list.map((l) => (
            <li key={l.slot}>
              <button
                type="button"
                disabled={busy}
                aria-label={`Trocar ${shortSlot(l.slot)}${l.professionalName ? `, com ${l.professionalName}` : ""}`}
                onClick={() => setOpen({ slot: l.slot })}
                className={cn("grid min-h-[52px] w-full content-center rounded-[14px] bg-card px-3 py-1.5 text-left leading-tight ring-1 transition-shadow hover:ring-ink", changed.includes(l.slot) ? "ring-[1.5px] ring-ink" : "ring-line")}
              >
                <span className="text-[12.5px] capitalize text-fg-2">{shortDay(l.slot.slice(0, 10))}</span>
                <span className="truncate text-[15px] font-semibold tabular-nums text-ink">
                  {l.slot.slice(11)}
                  {pros.length > 1 && <span className="text-[12.5px] font-normal text-fg-2"> {l.professionalName}</span>}
                </span>
              </button>
            </li>
          ))}
          {missing > 0 && (
            <li>
              <button type="button" disabled={busy} onClick={() => setOpen({ slot: null })} className="flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-line-2 px-2 text-[13.5px] font-semibold text-ink transition-colors hover:border-ink">
                <Plus className="size-4" aria-hidden /> Escolher
              </button>
            </li>
          )}
        </ul>
        {(plan.short || plan.skipped.length > 0) && (
          <div className="grid gap-1 px-0.5 text-[13px] leading-snug text-fg">
            {plan.short && missing > 0 && <p>{plan.short.text}</p>}
            {plan.skipped.length > 0 && (
              <details className="group">
                <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 text-fg-2 [&::-webkit-details-marker]:hidden">
                  <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                  <span className="underline-offset-4 group-hover:underline">{plan.skipped.length === 1 ? "1 data pulada" : `${plan.skipped.length} datas puladas`}</span>
                </summary>
                <ul className="grid gap-1 pb-1 pl-5">
                  {plan.skipped.map((s) => (
                    <li key={s.slot}>
                      <b className="font-semibold text-ink">{shortDay(s.slot.slice(0, 10))}</b> {s.text}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        {list.length > 0 && (
          <button type="button" disabled={busy} onClick={() => void confirm()} className={cn(planButton, "min-h-12! w-full bg-ink text-[15px]! text-on-ink hover:opacity-90 sm:w-auto sm:px-6")}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {confirmText(list.length, toBook, e.kind === "TRIAL")}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => setOffering(true)} className={cn(planButton, list.length ? "border-[1.5px] border-line-2 text-ink hover:border-ink" : "min-h-12! w-full bg-ink text-[15px]! text-on-ink hover:opacity-90 sm:w-auto sm:px-6")}>
          Mandar opções
        </button>
        {children}
      </div>
      {open && (
        <PickTime
          title={open.slot ? "Trocar aula" : "Mais uma aula"}
          note={open.slot ? shortSlot(open.slot) : undefined}
          enrollmentId={e.id}
          keep={list.filter((l) => l.slot !== open.slot)}
          slot={open.slot ?? undefined}
          onClose={() => setOpen(null)}
          onPick={(l) => {
            setList(replaceChoice(list, open.slot, l));
            setChanged([l.slot]);
            setOpen(null);
          }}
          remove={
            open.slot && list.length > 1
              ? {
                  text: "Tirar esta aula",
                  run: () => {
                    setList(replaceChoice(list, open.slot, null));
                    setOpen(null);
                  },
                }
              : undefined
          }
        />
      )}
      {offering && <OffersWindow e={e} suggested={list} onClose={() => setOffering(false)} onSent={onDone} />}
      {ask}
    </div>
  );
}
