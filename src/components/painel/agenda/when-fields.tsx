"use client";

import { useState } from "react";
import { BLOCK_DAYS_AHEAD } from "@/lib/agenda-board";
import { fromMinutes, toMinutes, type Professional } from "@/lib/booking";
import { addDays, spanText } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import { Pills } from "../charge/ui";
import { TALL } from "../nutrition/parts";
import { FIELD } from "./ui";

/** Onde o compromisso começa: o vão tocado ou o primeiro horário livre. `proId` undefined = a loja ainda escolhe quem */
export type NewSeed = { day: string; start: number; end: number; proId: string | null | undefined; note?: string };

const LENGTHS = [30, 60, 90, 120];
export const LABEL = "grid min-w-0 gap-1.5 text-[13.5px] font-semibold text-ink";

/**
 * Dia, hora, quanto tempo e com quem: o que o compromisso e a consulta têm igual. `what`: "O compromisso", "A consulta".
 * `keeps`: mudar o começo leva o fim junto, para a consulta de 45 min continuar com 45
 */
export function useWhen(seed: NewSeed, what: string, team: boolean, keeps = false) {
  const [day, setDay] = useState(seed.day);
  const [start, putStart] = useState(fromMinutes(seed.start));
  /** o último começo escrito: o campo de hora fica vazio enquanto se digita */
  const [base, setBase] = useState(seed.start);
  const [length, setLength] = useState(LENGTHS.includes(seed.end - seed.start) ? seed.end - seed.start : 0);
  const [end, setEnd] = useState(seed.end === 1440 ? "23:59" : fromMinutes(seed.end));
  const [who, setWho] = useState<string | undefined>(seed.proId === undefined ? undefined : (seed.proId ?? ""));
  function setStart(v: string) {
    putStart(v);
    if (!v) return;
    const moved = end ? toMinutes(end) + toMinutes(v) - base : NaN;
    if (keeps && !length && moved < 1440 && moved > toMinutes(v)) setEnd(fromMinutes(moved));
    setBase(toMinutes(v));
  }
  const from = start ? toMinutes(start) : NaN;
  const to = length ? from + length : end ? toMinutes(end) : NaN;
  const wrong = !day
    ? "Escolha o dia."
    : !Number.isFinite(from)
      ? "Escolha a hora de começar."
      : !Number.isFinite(to) || to <= from
        ? "O fim precisa ser depois do começo."
        : to > 1440
          ? `${what} precisa terminar no mesmo dia.`
          : team && who === undefined
            ? "Escolha quem atende."
            : null;
  /** 45 min não está nos botões: vai para "Outro", com o fim escrito */
  function setMinutes(n: number) {
    const listed = LENGTHS.includes(n);
    setLength(listed ? n : 0);
    if (!listed && Number.isFinite(from)) setEnd(fromMinutes(Math.min(from + n, 1439)));
  }
  return {
    day, setDay, start, setStart, length, setLength, setMinutes, end, setEnd, who, setWho, from, to, wrong,
    /** dá para desenhar na linha do tempo, mesmo sem quem atende */
    fits: Boolean(day) && Number.isFinite(from) && to > from && to <= 1440,
    proId: (team && who) || null,
  };
}

/** `all`: vale também para todas as pessoas (um almoço); a consulta é sempre de alguém */
export function WhenFields({ w, today, pros, all = false }: { w: ReturnType<typeof useWhen>; today: string; pros: Professional[]; all?: boolean }) {
  return (
    <>
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2.5">
        <label className={LABEL}>
          Dia
          <input type="date" value={w.day} min={today} max={addDays(today, BLOCK_DAYS_AHEAD)} onChange={(e) => w.setDay(e.target.value)} className={FIELD} />
        </label>
        <label className={LABEL}>
          Começa às
          <input type="time" value={w.start} onChange={(e) => w.setStart(e.target.value)} className={FIELD} />
        </label>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <p className="text-[13.5px] font-semibold text-ink">Quanto tempo</p>
        <Pills
          className={TALL}
          label="Quanto tempo"
          value={w.length}
          onPick={(v) => {
            // "Outro" começa de onde estava
            if (!v && w.length && Number.isFinite(w.to) && w.to < 1440) w.setEnd(fromMinutes(w.to));
            w.setLength(v);
          }}
          options={[...LENGTHS.map((m) => ({ value: m, text: spanText(m) })), { value: 0, text: "Outro" }]}
        />
        {w.length === 0 && (
          <label className={cn(LABEL, "mt-1")}>
            Termina às
            <input type="time" value={w.end} onChange={(e) => w.setEnd(e.target.value)} className={FIELD} />
          </label>
        )}
      </div>

      {pros.length > 1 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-[13.5px] font-semibold text-ink">Quem</p>
          <Pills<string> className={TALL} label="Quem" value={w.who ?? "-"} onPick={w.setWho} options={[...pros.map((p) => ({ value: p.id, text: p.name })), ...(all ? [{ value: "", text: "Todas as pessoas" }] : [])]} />
        </div>
      )}
    </>
  );
}

/** Em cima do botão de salvar: o erro ou, antes dele, quem já está nessa hora */
export function SaveNotes({ error, taken }: { error: string | null; taken: string[] }) {
  if (error)
    return (
      <p role="alert" className="rounded-[14px] bg-danger/10 px-3.5 py-2.5 text-[13px] font-medium text-danger-deep">
        {error}
      </p>
    );
  if (!taken.length) return null;
  return (
    <p role="status" className="rounded-[14px] bg-sunken px-3.5 py-2.5 text-[13px] leading-snug text-fg">
      Nessa hora já tem <b className="font-semibold text-ink">{taken.slice(0, 2).join(" e ")}</b>
      {taken.length > 2 && ` e mais ${taken.length - 2}`}.
    </p>
  );
}
