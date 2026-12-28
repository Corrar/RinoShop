"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { BLOCK_DAYS_AHEAD, BLOCK_NOTE_MAX } from "@/lib/agenda-board";
import { fromMinutes, toMinutes, type Professional } from "@/lib/booking";
import { addDays, spanText } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import { Pills } from "../charge/ui";
import { CourierSheet } from "../courier/sheet";
import type { NewBlock } from "./block-sheet";
import { FIELD } from "./ui";

/** Onde o compromisso começa: o vão tocado ou o primeiro horário livre. `proId` undefined = a loja ainda escolhe quem */
export type NewSeed = { day: string; start: number; end: number; proId: string | null | undefined; note?: string };

const LENGTHS = [30, 60, 90, 120];
const label = "grid min-w-0 gap-1.5 text-[13.5px] font-semibold text-ink";

/**
 * Anota um compromisso na agenda (alguém que marcou por telefone, um almoço). Por baixo é um bloqueio com nome: tira o
 * horário da vitrine, não cria pedido e não avisa ninguém. `editing`: mexe num que já existe. `clash`: os nomes de quem já está nessa hora (avisa, não impede). `onDraft` desenha o rascunho na linha do tempo.
 */
export function NewSheet({ seed, editing = false, clash, today, pros, onDraft, onClose, onSave }: { seed: NewSeed; editing?: boolean; clash: (b: NewBlock) => string[]; today: string; pros: Professional[]; onDraft: (d: NewBlock | null) => void; onClose: () => void; onSave: (b: NewBlock) => Promise<string | null> }) {
  const [note, setNote] = useState(seed.note ?? "");
  const [day, setDay] = useState(seed.day);
  const [start, setStart] = useState(fromMinutes(seed.start));
  const [length, setLength] = useState(LENGTHS.includes(seed.end - seed.start) ? seed.end - seed.start : 0);
  const [end, setEnd] = useState(seed.end === 1440 ? "23:59" : fromMinutes(seed.end));
  const [who, setWho] = useState<string | undefined>(seed.proId === undefined ? undefined : (seed.proId ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const team = pros.length > 1;
  const from = start ? toMinutes(start) : NaN;
  const to = length ? from + length : end ? toMinutes(end) : NaN;
  const wrong = !day
    ? "Escolha o dia."
    : !Number.isFinite(from)
      ? "Escolha a hora de começar."
      : !Number.isFinite(to) || to <= from
        ? "O fim precisa ser depois do começo."
        : to > 1440
          ? "O compromisso precisa terminar no mesmo dia."
          : team && who === undefined
            ? "Escolha quem atende."
            : null;
  const title = note.trim();
  const taken = wrong ? [] : clash({ day, endDay: day, start: from, end: to, proId: (team && who) || null, note: title });

  useEffect(() => {
    onDraft(Number.isFinite(from) && to > from && to <= 1440 && day ? { day, endDay: day, start: from, end: to, proId: who || null, note: title } : null);
  }, [day, from, to, who, title, onDraft]);

  async function save() {
    if (wrong) return setError(wrong);
    setBusy(true);
    setError(null);
    const message = await onSave({ day, endDay: day, start: from, end: to, proId: (team && who) || null, note: title });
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
          {error && (
            <p role="alert" className="rounded-[14px] bg-danger/10 px-3.5 py-2.5 text-[13px] font-medium text-danger-deep">
              {error}
            </p>
          )}
          {!error && taken.length > 0 && (
            <p role="status" className="rounded-[14px] bg-sunken px-3.5 py-2.5 text-[13px] leading-snug text-fg">
              Nessa hora já tem <b className="font-semibold text-ink">{taken.slice(0, 2).join(" e ")}</b>
              {taken.length > 2 && ` e mais ${taken.length - 2}`}.
            </p>
          )}
          <button type="button" onClick={save} disabled={busy} className={buttonClass("ink", "lg", "w-full")}>
            {busy ? "Salvando…" : title ? "Salvar na agenda" : "Bloquear o horário"}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <label className={label}>
          <span>
            Título <span className="font-normal text-fg-2">(opcional, só você vê)</span>
          </span>
          <input value={note} maxLength={BLOCK_NOTE_MAX} autoComplete="off" placeholder="Ex.: Joana, unha em gel" onChange={(e) => setNote(e.target.value)} className={FIELD} />
        </label>

        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2.5">
          <label className={label}>
            Dia
            <input type="date" value={day} min={today} max={addDays(today, BLOCK_DAYS_AHEAD)} onChange={(e) => setDay(e.target.value)} className={FIELD} />
          </label>
          <label className={label}>
            Começa às
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={FIELD} />
          </label>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-[13.5px] font-semibold text-ink">
            Quanto tempo
          </p>
          <Pills
            label="Quanto tempo"
            value={length}
            onPick={(v) => {
              // "Outro" começa de onde estava
              if (!v && length && Number.isFinite(to) && to < 1440) setEnd(fromMinutes(to));
              setLength(v);
            }}
            options={[...LENGTHS.map((m) => ({ value: m, text: spanText(m) })), { value: 0, text: "Outro" }]}
          />
          {length === 0 && (
            <label className={cn(label, "mt-1")}>
              Termina às
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={FIELD} />
            </label>
          )}
        </div>

        {team && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            <p className="text-[13.5px] font-semibold text-ink">Quem</p>
            <Pills<string> label="Quem" value={who ?? "-"} onPick={setWho} options={[...pros.map((p) => ({ value: p.id, text: p.name })), { value: "", text: "Todas as pessoas" }]} />
          </div>
        )}
      </div>
    </CourierSheet>
  );
}
