"use client";

import { useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { sendOffersAction } from "@/app/painel/pedidos/matriculas/lesson-actions";
import { Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { ENROLL_REPLY_MAX } from "@/lib/enrollment";
import type { BoardEnrollment } from "@/lib/enrollments";
import type { PlannedLesson } from "@/lib/lesson-plan";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark, Window } from "../addons/window";
import { replaceChoice, shortDay } from "./desk";
import { PickTime } from "./pick-time";
import { chatLink } from "./school-book";

/** o mesmo teto do servidor (lesson-context.ts, que não pode vir para a tela) */
const MAX = 5;

/** Até 5 horários para o aluno escolher. Começa com os da sugestão */
export function OffersWindow({ e, suggested, onClose, onSent }: { e: BoardEnrollment; suggested: PlannedLesson[]; onClose: () => void; onSent?: () => void }) {
  const [list, setList] = useState(() => suggested.slice(0, MAX));
  const [reply, setReply] = useState("");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    const r = await runAction(() => sendOffersAction({ enrollmentId: e.id, lessons: list.map((l) => ({ slot: l.slot, professionalId: l.professionalId })), reply }));
    setBusy(false);
    if (!r?.ok) return;
    if (r.chat) toast(r.message, "info", chatLink(r.chat));
    onSent?.();
    onClose();
  };
  return (
    <>
      <Window
        title="Mandar opções"
        note={`${e.studentName.split(/\s+/)[0]} escolhe no app. Nada fica reservado até lá.`}
        onClose={onClose}
        busy={busy}
        footer={
          <button type="button" disabled={busy || !list.length} onClick={() => void send()} className={cn(dark, "flex-1")}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {list.length === 1 ? "Mandar 1 opção" : `Mandar ${list.length || ""} opções`}
          </button>
        }
      >
        <ul className="divide-y divide-line rounded-[22px] bg-card px-4 shadow-float">
          {list.map((l) => (
            <li key={l.slot} className="flex min-h-[52px] items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-[15px] text-ink">
                <b className="font-semibold capitalize">{shortDay(l.slot.slice(0, 10))}</b>, {l.slot.slice(11)}
                {l.professionalName && <span className="text-fg-2"> · {l.professionalName}</span>}
              </span>
              <button type="button" disabled={busy} aria-label={`Tirar ${shortDay(l.slot.slice(0, 10))}, ${l.slot.slice(11)}`} onClick={() => setList(replaceChoice(list, l.slot, null))} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-hover hover:text-ink">
                <X className="size-[18px]" aria-hidden />
              </button>
            </li>
          ))}
          {list.length < MAX && (
            <li>
              <button type="button" disabled={busy} onClick={() => setPicking(true)} className="flex min-h-[52px] w-full items-center gap-2 text-left text-[14.5px] font-semibold text-ink">
                <Plus className="size-[18px]" aria-hidden /> Outro horário
              </button>
            </li>
          )}
        </ul>
        <Input aria-label="Recado (opcional)" placeholder="Recado para o aluno (opcional)" value={reply} maxLength={ENROLL_REPLY_MAX} autoComplete="off" onChange={(ev) => setReply(ev.target.value)} />
      </Window>
      {picking && (
        <PickTime
          title="Mais uma opção"
          enrollmentId={e.id}
          onClose={() => setPicking(false)}
          onPick={(l) => {
            setList(replaceChoice(list, null, l));
            setPicking(false);
          }}
        />
      )}
    </>
  );
}
