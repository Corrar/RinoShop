"use client";

import { useState, type ReactNode } from "react";
import { markLessonAction } from "@/app/painel/pedidos/matriculas/actions";
import { moveLessonAction, type LessonsResult } from "@/app/painel/pedidos/matriculas/lesson-actions";
import { toast } from "@/components/ui/toast";
import type { ChoiceProblem } from "@/lib/lesson-booking";
import { reportActionFailure, runAction } from "@/lib/safe-action";
import { AskWindow } from "../addons/window";
import { shortSlot } from "./desk";
import { PickTime } from "./pick-time";

/** Aluno sem aviso do app ligado: a conversa pronta vai junto do "deu certo" */
export const chatLink = (chat: string | null | undefined) => (chat ? { href: chat, label: "Avisar o aluno no WhatsApp", newTab: true } : undefined);

/** Os avisos, cada motivo uma vez */
const warnings = (list: ChoiceProblem[]) => [...new Set(list.flatMap((p) => p.issues.map((i) => i.text)))].slice(0, 4).join(" ");

/**
 * Marcar pela escola: passou dos limites dela, pergunta e manda de novo com `force`. Com um motivo que nunca passa
 * (professor ocupado), devolve os problemas para a tela trocar a aula.
 */
export function useSchoolBook(): { busy: boolean; send: (run: (force: boolean) => Promise<LessonsResult>) => Promise<true | ChoiceProblem[] | false>; ask: ReactNode } {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<{ text: string; answer: (yes: boolean) => void } | null>(null);

  const send = async (run: (force: boolean) => Promise<LessonsResult>): Promise<true | ChoiceProblem[] | false> => {
    if (busy) return false;
    setBusy(true);
    try {
      let r = await run(false);
      if (!r.ok && r.problems?.length && !r.problems.some((p) => p.issues.some((i) => i.hard))) {
        const text = warnings(r.problems);
        const yes = await new Promise<boolean>((answer) => setOver({ text, answer }));
        setOver(null);
        if (!yes) return false;
        r = await run(true);
      }
      if (r.ok) {
        toast.success(r.message, chatLink(r.chat));
        return true;
      }
      const hard = r.problems?.filter((p) => p.issues.some((i) => i.hard)) ?? [];
      if (hard.length) return hard;
      toast.error(r.message);
      return false;
    } catch (e) {
      reportActionFailure(e);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, send, ask: over && <AskWindow title="Marcar assim mesmo?" text={over.text} yes="Marcar assim mesmo" onAnswer={over.answer} /> };
}

/** Uma aula já marcada: novo horário com um toque, ou desmarcar. O aluno é avisado dos dois */
export function MoveLesson({ lesson: l, onClose, onDone }: { lesson: { id: string; enrollmentId: string; slot: string; studentName: string }; onClose: () => void; onDone?: () => void }) {
  const { busy, send, ask } = useSchoolBook();
  const [dropping, setDropping] = useState(false);
  const done = () => {
    onDone?.();
    onClose();
  };
  return (
    <>
      <PickTime
        title="Novo horário"
        note={`${l.studentName} · agora: ${shortSlot(l.slot)}`}
        enrollmentId={l.enrollmentId}
        movingId={l.id}
        slot={l.slot}
        busy={busy || dropping}
        onClose={onClose}
        onPick={(to) =>
          void send((force) => moveLessonAction({ lessonId: l.id, to: { slot: to.slot, professionalId: to.professionalId }, force })).then((r) => {
            if (r === true) return done();
            if (r) toast.error(r[0].issues[0].text);
          })
        }
        remove={{
          text: "Desmarcar aula",
          run: () => {
            setDropping(true);
            void runAction(() => markLessonAction({ lessonId: l.id, status: "CANCELLED" })).then((r) => {
              setDropping(false);
              if (r?.ok) done();
            });
          },
        }}
      />
      {ask}
    </>
  );
}
