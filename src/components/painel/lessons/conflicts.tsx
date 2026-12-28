"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { moveTogetherAction, suggestAction } from "@/app/painel/pedidos/matriculas/lesson-actions";
import { toast } from "@/components/ui/toast";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark, Window } from "../addons/window";
import { nearestTime, shortSlot } from "../enrollments/desk";
import { MoveLesson } from "../enrollments/school-book";

const pill = "inline-flex h-11 shrink-0 items-center rounded-full border-[1.5px] border-line-2 px-4 text-[14px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50";
const slotOf = (i: AgendaItem) => `${i.day}|${i.time}`;
const isLesson = (i: AgendaItem) => !i.orderId && Boolean(i.enrollmentId);

/**
 * Quem já estava marcado em cima do horário que acabou de ficar ocupado. Nada foi desmarcado: o app acha o horário
 * livre mais perto para cada aula, a escola confere e troca todas de uma vez, ou escolhe uma por uma.
 */
export function Conflicts({ items, onClose }: { items: AgendaItem[]; onClose: () => void }) {
  const [moving, setMoving] = useState<AgendaItem | null>(null);
  const [done, setDone] = useState<string[]>([]);
  // trocada, mas o aluno não tem aviso ligado: a conversa pronta, por matrícula, fica na primeira linha dele
  const [chats, setChats] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const left = items.filter((i) => isLesson(i) && !done.includes(i.id));
  const ready = left.filter((i) => plan[i.id]);
  const chatOf = (i: AgendaItem) => (i.enrollmentId && items.find((x) => x.enrollmentId === i.enrollmentId && done.includes(x.id))?.id === i.id ? chats[i.enrollmentId] : undefined);

  /** uma de cada vez: cada resposta já conta com as anteriores da mesma pessoa */
  async function find() {
    setBusy(true);
    const found: Record<string, string> = {};
    try {
      for (const i of left) {
        const r = await suggestAction({ enrollmentId: i.enrollmentId!, movingId: i.id });
        if (!r.ok) continue;
        const taken = Object.values(found);
        const free = r.suggestion.days.map((d) => ({ day: d.day, times: d.times.filter((t) => !taken.includes(`${d.day}|${t}`)) }));
        const slot = nearestTime(free, slotOf(i));
        if (slot) found[i.id] = slot;
      }
      if (!Object.keys(found).length) toast.error("Nenhum horário livre nos dias em que o aluno pode. Troque uma por uma.");
    } catch (e) {
      reportActionFailure(e);
    }
    setPlan(found);
    setBusy(false);
  }
  async function swap() {
    setBusy(true);
    const ok: string[] = [];
    try {
      const r = await moveTogetherAction({ moves: ready.map((i) => ({ lessonId: i.id, to: { slot: plan[i.id], professionalId: null } })) });
      if (r.ok) {
        ok.push(...r.done);
        setChats((c) => ({ ...c, ...r.chats }));
      }
    } catch (e) {
      reportActionFailure(e);
    }
    setDone((d) => [...d, ...ok]);
    // o que o servidor recusou perde a proposta e volta a pedir um horário
    setPlan((p) => Object.fromEntries(Object.entries(p).filter(([id]) => ok.includes(id))));
    setBusy(false);
    const missing = ready.length - ok.length;
    if (missing) toast.error(`${missing === 1 ? "1 aula ainda precisa" : `${missing} aulas ainda precisam`} de outro horário.`);
    else toast.success(ok.length === 1 ? "Aula trocada." : `${ok.length} aulas trocadas.`);
  }

  return (
    <>
      <Window
        title={items.length === 1 ? "Já há 1 marcado nesse horário" : `Já há ${items.length} marcados nesse horário`}
        note="O horário foi salvo e nada foi desmarcado."
        onClose={onClose}
        busy={busy}
        footer={
          left.length > 0 && (
            <button type="button" disabled={busy} onClick={() => void (ready.length ? swap() : find())} className={cn(dark, "flex-1")}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : !ready.length && <Sparkles aria-hidden />}
              {!ready.length ? "Achar outros horários" : ready.length === 1 ? "Trocar a aula" : `Trocar as ${ready.length}`}
            </button>
          )
        }
      >
        <ul className="divide-y divide-line rounded-[22px] bg-card px-4 shadow-float">
          {items.map((i) => (
            <li key={i.id} className="flex min-h-[64px] items-center gap-3 py-2">
              <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
                <b className="block text-[15px] font-semibold text-ink">{i.name}</b>
                <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-fg-2">
                  <span className={cn("first-letter:uppercase", plan[i.id] && plan[i.id] !== slotOf(i) && "line-through")}>{shortSlot(slotOf(i))}</span>
                  {plan[i.id] ? (
                    <>
                      <ArrowRight className="size-3.5" aria-label="passa para" />
                      <b className="font-semibold text-ink">{plan[i.id] === slotOf(i) ? "mesma hora, outro professor" : shortSlot(plan[i.id])}</b>
                    </>
                  ) : (
                    <span>· {i.services}</span>
                  )}
                </span>
              </span>
              {chatOf(i) ? (
                <a href={chatOf(i)} target="_blank" rel="noopener noreferrer" aria-label={`Avisar ${i.name} no WhatsApp`} className={cn(pill, "gap-1.5")}>
                  <WhatsAppIcon className="size-4 text-[#25D366]" /> Avisar
                </a>
              ) : done.includes(i.id) ? (
                <span className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-mint-deep">
                  <Check className="size-4" aria-hidden /> Trocada
                </span>
              ) : isLesson(i) ? (
                <button type="button" disabled={busy} aria-label={`Trocar ${i.name}, ${shortSlot(slotOf(i))}`} onClick={() => setMoving(i)} className={pill}>
                  {plan[i.id] ? "Outro" : "Trocar"}
                </button>
              ) : (
                <Link href={`/painel/agenda?dia=${i.day}`} className={pill}>
                  Ver
                </Link>
              )}
            </li>
          ))}
        </ul>
      </Window>
      {moving && (
        <MoveLesson
          lesson={{ id: moving.id, enrollmentId: moving.enrollmentId!, slot: slotOf(moving), studentName: moving.name }}
          onClose={() => setMoving(null)}
          onDone={() => {
            setDone((d) => [...d, moving.id]);
            // já trocada à mão: a proposta não vale mais
            setPlan((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== moving.id)));
          }}
        />
      )}
    </>
  );
}
