"use client";

import { useId, useState } from "react";
import { BLOCK_DAYS_AHEAD, BLOCK_NOTE_MAX } from "@/lib/agenda-board";
import { toMinutes, type Professional } from "@/lib/booking";
import { addDays, diffDays } from "@/lib/calendar-grid";
import { CourierSheet } from "../courier/sheet";
import { Pills } from "../charge/ui";
import { TALL } from "../nutrition/parts";
import { buttonClass } from "@/components/ui/button";
import { ddmm, FIELD } from "./ui";

export type NewBlock = { day: string; endDay: string; start: number; end: number; proId: string | null; note: string };

const NOTES = ["Férias", "Folga", "Almoço", "Feriado"];

/** Férias, almoço ou vários dias seguidos: de/até, dia inteiro ou umas horas, de quem e por quê */
export function BlockSheet({ day, today, pro, pros, onClose, onSave }: { day: string; today: string; pro: string | null; pros: Professional[]; onClose: () => void; onSave: (b: NewBlock) => Promise<string | null> }) {
  const id = useId();
  const [from, setFrom] = useState(day);
  const [to, setTo] = useState(day);
  const [whole, setWhole] = useState(true);
  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("14:00");
  const [who, setWho] = useState(pro ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wrong = !from || !to ? "Escolha os dias." : to < from ? "O último dia precisa ser igual ou depois do primeiro." : !whole && (!start || !end || toMinutes(end) <= toMinutes(start)) ? "O fim precisa ser depois do começo." : null;
  const n = wrong ? 0 : diffDays(from, to) + 1;

  async function save() {
    if (wrong) return setError(wrong);
    setBusy(true);
    setError(null);
    const message = await onSave({ day: from, endDay: to, start: whole ? 0 : toMinutes(start), end: whole ? 1440 : toMinutes(end), proId: who || null, note: note.trim() });
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <CourierSheet
      title="Férias ou vários dias"
      text="Ninguém consegue marcar nesse período."
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" onClick={save} disabled={busy} className={buttonClass("ink", "lg", "w-full")}>
          {busy ? "Bloqueando…" : n > 1 ? `Bloquear ${n} dias` : n === 1 ? `Bloquear ${ddmm(from)}` : "Bloquear"}
        </button>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <div className="grid grid-cols-2 gap-2.5">
          <label className="grid min-w-0 gap-1.5 text-[13.5px] font-semibold text-ink">
            De
            <input
              type="date"
              value={from}
              min={today}
              max={addDays(today, BLOCK_DAYS_AHEAD)}
              onChange={(e) => {
                setFrom(e.target.value);
                if (e.target.value > to) setTo(e.target.value);
              }}
              className={FIELD}
            />
          </label>
          <label className="grid min-w-0 gap-1.5 text-[13.5px] font-semibold text-ink">
            Até
            <input type="date" value={to} min={from || today} max={addDays(today, BLOCK_DAYS_AHEAD)} onChange={(e) => setTo(e.target.value)} className={FIELD} />
          </label>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
          <Pills
            className={TALL}
            label="Quanto do dia"
            value={whole ? 1 : 0}
            onPick={(v) => setWhole(v === 1)}
            options={[
              { value: 1, text: "Dia inteiro" },
              { value: 0, text: "Só umas horas" },
            ]}
          />
          {!whole && (
            <div className="grid grid-cols-2 gap-2.5">
              <input type="time" aria-label="Começa às" value={start} onChange={(e) => setStart(e.target.value)} className={FIELD} />
              <input type="time" aria-label="Termina às" value={end} onChange={(e) => setEnd(e.target.value)} className={FIELD} />
            </div>
          )}
        </div>

        {pros.length > 1 && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            <p className="text-[13.5px] font-semibold text-ink">Quem</p>
            <Pills className={TALL} label="Quem" value={who} onPick={setWho} options={[{ value: "", text: "Todas as pessoas" }, ...pros.map((p) => ({ value: p.id, text: p.name }))]} />
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <label htmlFor={id} className="text-[13.5px] font-semibold text-ink">
            Motivo <span className="font-normal text-fg-3">(opcional, só você vê)</span>
          </label>
          <input id={id} value={note} maxLength={BLOCK_NOTE_MAX} placeholder="Ex.: Viagem" onChange={(e) => setNote(e.target.value)} className={FIELD} />
          <div className="flex flex-wrap gap-1.5">
            {NOTES.map((t) => (
              <button key={t} type="button" aria-pressed={note === t} onClick={() => setNote(note === t ? "" : t)} className="h-11 rounded-full bg-sunken px-3.5 text-[13px] font-medium text-fg transition-colors hover:bg-raised aria-pressed:bg-ink aria-pressed:text-on-ink">
                {t}
              </button>
            ))}
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-[14px] bg-danger/10 px-3.5 py-2.5 text-[13px] font-medium text-danger-deep">
            {error}
          </p>
        )}
      </div>
    </CourierSheet>
  );
}
