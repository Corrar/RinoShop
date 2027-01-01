"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { BLOCK_DAYS_AHEAD, BLOCK_NOTE_MAX } from "@/lib/agenda-board";
import { fromMinutes, toMinutes } from "@/lib/booking";
import { addDays } from "@/lib/calendar-grid";
import type { PeriodPerson } from "@/lib/home/period-agenda";
import { noteSpan, wholePart, type NOTE_SPAN } from "@/lib/home/note-span";
import { CourierSheet } from "../courier/sheet";
import { Pills } from "../charge/ui";
import { TALL } from "../nutrition/parts";
import { FIELD } from "./ui";
import { LABEL, SaveNotes } from "./when-fields";

export type NoteDraft = { name: string; day: string; start: number; end: number };
type Part = keyof typeof NOTE_SPAN;
const PARTS = [
  { value: "MORNING", text: "Manhã" },
  { value: "AFTERNOON", text: "Tarde" },
  { value: "EVENING", text: "Noite" },
] as const;
const partAt = (start: number): Part => (start < 720 ? "MORNING" : start < 1080 ? "AFTERNOON" : "EVENING");

/** Anota quem marcou por fora (WhatsApp, telefone, balcão). Não cria pedido e não avisa ninguém */
export function PeriodNoteSheet({ day: first, today, old, onClose, onSave, onErase }: { day: string; today: string; old?: PeriodPerson; onClose: () => void; onSave: (d: NoteDraft, key: string) => Promise<string | null>; onErase?: () => void }) {
  const was = old?.note;
  const [name, setName] = useState(old?.name ?? "");
  const [day, setDay] = useState(was?.day ?? first);
  const [part, setPart] = useState<Part>(was ? partAt(was.start) : first === today ? partAt(new Date().getHours() * 60) : "MORNING");
  const [time, setTime] = useState(was && !wholePart(was) ? fromMinutes(was.start) : "");
  // a mesma até a folha fechar: salvar de novo depois de uma falha não anota duas vezes
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** o dia que passou fica como está: só dá para apagar */
  const past = was !== undefined && was.day < today;

  async function save() {
    if (!name.trim()) return setError("Escreva quem vem.");
    if (!day) return setError("Escolha o dia.");
    const at = time ? toMinutes(time) : null;
    const [start, end] = noteSpan(part, at, was);
    setBusy(true);
    setError(null);
    const message = await onSave({ name: name.trim(), day, start, end }, key);
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <CourierSheet
      title={old ? (past ? old.name : "Mudar anotação") : "Anotar atendimento"}
      text={old ? undefined : "Para quem marcou por fora. Só você vê."}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <SaveNotes error={error} taken={[]} />
          {!past && (
            <button type="button" onClick={save} disabled={busy} className={buttonClass("ink", "lg", "w-full")}>
              {busy ? "Salvando…" : "Salvar"}
            </button>
          )}
          {onErase && (
            <button type="button" onClick={onErase} disabled={busy} className={buttonClass(past ? "ink" : "ghost", past ? "lg" : "md", "w-full")}>
              Apagar
            </button>
          )}
        </>
      }
    >
      {!past && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <label className={LABEL}>
            Quem vem
            <input value={name} maxLength={BLOCK_NOTE_MAX} autoComplete="off" placeholder="Ex.: Joana" onChange={(e) => setName(e.target.value)} className={FIELD} />
          </label>
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2.5">
            <label className={LABEL}>
              Dia
              <input type="date" value={day} min={today} max={addDays(today, BLOCK_DAYS_AHEAD)} onChange={(e) => setDay(e.target.value)} className={FIELD} />
            </label>
            <label className={LABEL}>
              <span>
                Hora <span className="font-normal text-fg-2">(opcional)</span>
              </span>
              <input
                type="time"
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  if (e.target.value) setPart(partAt(toMinutes(e.target.value)));
                }}
                className={FIELD}
              />
            </label>
          </div>
          <Pills<Part>
            className={TALL}
            label="Parte do dia"
            value={part}
            onPick={(p) => {
              setPart(p);
              // a hora de outra parte do dia não vale mais
              if (time && partAt(toMinutes(time)) !== p) setTime("");
            }}
            options={PARTS}
          />
        </div>
      )}
    </CourierSheet>
  );
}
