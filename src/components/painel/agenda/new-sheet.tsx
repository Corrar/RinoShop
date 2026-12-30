"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { BLOCK_NOTE_MAX } from "@/lib/agenda-board";
import type { Professional } from "@/lib/booking";
import { CourierSheet } from "../courier/sheet";
import type { NewBlock } from "./block-sheet";
import { FIELD } from "./ui";
import { LABEL, SaveNotes, useWhen, WhenFields, type NewSeed } from "./when-fields";

/**
 * Anota um compromisso na agenda (alguém que marcou por telefone, um almoço). Por baixo é um bloqueio com nome: tira o
 * horário da vitrine, não cria pedido e não avisa ninguém. `editing`: mexe num que já existe. `clash`: os nomes de quem já está nessa hora (avisa, não impede). `onDraft` desenha o rascunho na linha do tempo.
 */
export function NewSheet({ seed, editing = false, clash, today, pros, onDraft, onClose, onSave }: { seed: NewSeed; editing?: boolean; clash: (b: NewBlock) => string[]; today: string; pros: Professional[]; onDraft: (d: NewBlock | null) => void; onClose: () => void; onSave: (b: NewBlock) => Promise<string | null> }) {
  const [note, setNote] = useState(seed.note ?? "");
  const w = useWhen(seed, "O compromisso", pros.length > 1);
  const { day, from, to, who, wrong, fits } = w;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title = note.trim();
  const block: NewBlock = { day, endDay: day, start: from, end: to, proId: w.proId, note: title };
  const taken = wrong ? [] : clash(block);

  useEffect(() => {
    onDraft(fits ? { day, endDay: day, start: from, end: to, proId: who || null, note: title } : null);
  }, [fits, day, from, to, who, title, onDraft]);

  async function save() {
    if (wrong) return setError(wrong);
    setBusy(true);
    setError(null);
    const message = await onSave(block);
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <CourierSheet
      title={editing ? "Mudar compromisso" : "Novo compromisso"}
      text="O horário sai da vitrine. Ninguém recebe aviso."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <SaveNotes error={error} taken={taken} />
          <button type="button" onClick={save} disabled={busy} className={buttonClass("ink", "lg", "w-full")}>
            {busy ? "Salvando…" : title ? "Salvar na agenda" : "Bloquear o horário"}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <label className={LABEL}>
          <span>
            Título <span className="font-normal text-fg-2">(opcional, só você vê)</span>
          </span>
          <input value={note} maxLength={BLOCK_NOTE_MAX} autoComplete="off" placeholder="Ex.: Joana, unha em gel" onChange={(e) => setNote(e.target.value)} className={FIELD} />
        </label>
        <WhenFields w={w} today={today} pros={pros} all />
      </div>
    </CourierSheet>
  );
}
