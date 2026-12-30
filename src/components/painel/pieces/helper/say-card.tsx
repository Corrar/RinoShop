"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Loader2, X } from "lucide-react";
import { PieceArt } from "@/components/site/piece-art";
import { moveText, type Left } from "@/lib/piece-agent/say";
import type { Doubt, Move, Said } from "@/lib/piece-agent/types";
import { cn } from "@/lib/utils";
import type { VariantKey } from "@/lib/variants";
import { SURFACE } from "../../surface";
import type { PieceRow } from "../list";
import { doubtText, type Unread } from "./view";

type Moves = Extract<Said, { kind: "moves" }>;
const go = "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60 motion-reduce:transition-none [&_svg]:size-[18px]";
const option = "min-h-11 min-w-0 rounded-[16px] bg-sunken text-ink transition-transform active:scale-[.97] disabled:opacity-60 motion-reduce:transition-none";

/** O que a frase quer dizer: um toque confirma. Na dúvida, mostra as opções e não escolhe sozinho */
export function SayCard({ box, said, rows, errors, notes, rest, busy, onConfirm, onPick, onClose }: { /** o cartão: a tecla Buscar leva o foco ao que está marcado com data-next */ box: RefObject<HTMLElement | null>; said: Moves; rows: PieceRow[]; /** por que cada uma não deu certo */ errors: string[]; /** o que da frase ficou de fora */ notes: Left[]; /** o resto do que já foi confirmado: tem como fechar */ rest: boolean; busy: boolean; onConfirm: () => void; onPick: (index: number, value: string | VariantKey) => void; onClose: () => void }) {
  const { moves, doubts } = said;
  // respondeu a dúvida: o botão tocado some, e o foco segue para o que vem depois
  const picked = useRef(false);
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    box.current?.querySelector<HTMLElement>("[data-next]")?.focus({ preventScroll: true });
  }, [said, box]);

  const many = moves.length + doubts.length > 1;
  const button = moves.length > 0 && !doubts.length && (
    <button type="button" data-next onClick={onConfirm} disabled={busy} aria-busy={busy} className={cn(go, many && "w-full sm:w-auto sm:justify-self-start")}>
      {busy && <Loader2 className="animate-spin" aria-hidden />}
      {errors.length ? "Tentar de novo" : many ? `Confirmar ${moves.length}` : "Confirmar"}
    </button>
  );
  return (
    // o Enter que trouxe o foco até aqui, ainda apertado, não escolhe nem confirma
    <section ref={box} onKeyDown={(e) => e.key === "Enter" && e.repeat && e.preventDefault()} aria-label="Confira antes de confirmar" className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-3.5 p-4")}>
      {rest && (
        <div className="-my-2 flex items-center gap-2">
          <b className="min-w-0 flex-1 text-[14px] font-semibold text-ink">{moves.length === 1 ? "Esta não deu certo" : "Estas não deram certo"}</b>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="-mr-2 grid size-11 place-items-center rounded-full text-fg-3 hover:text-ink">
            <X className="size-4" />
          </button>
        </div>
      )}
      {moves.map((m, i) => (
        <MoveLine key={i} move={m} row={rows.find((p) => p.id === m.id)} error={errors[i]}>
          {!many && button}
        </MoveLine>
      ))}
      {doubts.map((d, i) => (
        <DoubtLine
          key={i}
          doubt={d}
          rows={rows}
          first={i === 0}
          busy={busy}
          onPick={(value) => {
            picked.current = true;
            onPick(i, value);
          }}
        />
      ))}
      {notes.map((n) => (
        <p key={n.text} className="text-[13.5px] leading-snug text-fg-2">
          {n.text}
        </p>
      ))}
      {many && button}
    </section>
  );
}

const photo = "h-[60px] w-[48px]";
function MoveLine({ move, row, error, children }: { move: Move; row?: PieceRow; error?: string; children?: React.ReactNode }) {
  if (!row) return null;
  const { title, detail } = moveText(move, row);
  return (
    <div className="flex items-center gap-3">
      <PieceArt name="" imageUrl={row.imageUrl} emoji={row.emoji} priority sizes="48px" rounded="rounded-[12px]" className={photo} />
      <p className="grid min-w-0 flex-1 leading-snug">
        <span className="text-[13px] text-fg-2">{title}</span>
        <b className="line-clamp-3 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{detail}</b>
        {error && <span className="text-[13px] text-danger-deep">{error}</span>}
      </p>
      {children}
    </div>
  );
}

function DoubtLine({ doubt: d, rows, first, busy, onPick }: { doubt: Doubt; rows: PieceRow[]; first: boolean; busy: boolean; onPick: (value: string | VariantKey) => void }) {
  const { question, names } = doubtText(d, rows);
  const next = (i: number) => (first && i === 0 ? { "data-next": true } : {});
  if (d.ask === "piece")
    return (
      <div role="group" aria-label={question} className="grid gap-2">
        <p className="text-[14px] font-semibold text-ink">{question}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {d.ids.map((id, i) => {
            const p = rows.find((x) => x.id === id);
            return (
              <button key={id} type="button" disabled={busy} onClick={() => onPick(id)} {...next(i)} className={cn(option, "flex items-center gap-2.5 p-1.5 pr-2.5 text-left")}>
                <PieceArt name="" imageUrl={p?.imageUrl} emoji={p?.emoji ?? ""} sizes="40px" rounded="rounded-[11px]" className="h-[50px] w-[40px] bg-card" />
                <span className="grid min-w-0 leading-tight">
                  <b className="line-clamp-2 text-[13.5px] font-semibold [overflow-wrap:anywhere]">{names[i]}</b>
                  <span className="truncate text-[12.5px] tabular-nums text-fg-2">{p?.price}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  const p = rows.find((x) => x.id === d.id);
  return (
    <div role="group" aria-label={`${p?.name ?? ""}: ${question}`} className="flex items-start gap-3">
      <PieceArt name="" imageUrl={p?.imageUrl} emoji={p?.emoji ?? ""} priority sizes="48px" rounded="rounded-[12px]" className={photo} />
      <div className="grid min-w-0 flex-1 gap-2 leading-snug">
        <p>
          <b className="block text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{p?.name}</b>
          <span className="text-[13px] text-fg-2">{question}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {d.keys.map((k, i) => (
            <button key={`${k.s}|${k.c}`} type="button" disabled={busy} onClick={() => onPick(k)} {...next(i)} className={cn(option, "min-w-[52px] px-3.5 text-[15px] font-semibold")}>
              {names[i]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const quietButton = "inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-transform active:scale-[.97] motion-reduce:transition-none";
/** Parece um pedido e as regras não fecharam: uma linha discreta, e a busca continua embaixo */
export function Unclear({ now, notes, onAsk, onCancel, onCount }: { now: Asking; notes: Left[]; onAsk: () => void; onCancel: () => void; /** a peça está sem quantidade: abre a folha dela */ onCount: (id: string) => void }) {
  if (notes.length) {
    const [n] = notes;
    const id = n.reason === "uncounted" || n.reason === "empty" ? n.id : null;
    return (
      <div className="flex min-h-11 items-center gap-3 px-2">
        <p className="min-w-0 flex-1 text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{n.text}</p>
        {id && (
          <button type="button" onClick={() => onCount(id)} className={quietButton}>
            {n.reason === "empty" ? "Repor" : "Contar"}
          </button>
        )}
      </div>
    );
  }
  const text = now === "busy" ? "Lendo…" : now ? UNREAD[now] : "Quer registrar isto?";
  return (
    <div className="flex min-h-11 items-center gap-3 px-2">
      <p className="flex min-w-0 flex-1 items-center gap-2 text-[14px] leading-snug text-fg-2">
        {now === "busy" && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
        {text}
      </p>
      {now === "busy" ? (
        <button type="button" onClick={onCancel} className={quietButton}>
          Cancelar
        </button>
      ) : !now || now === "fail" ? (
        <button type="button" onClick={onAsk} className={quietButton}>
          {now === "fail" ? "Tentar de novo" : "Entender"}
        </button>
      ) : null}
    </div>
  );
}

type Asking = "busy" | Unread | null;
const UNREAD: Record<Unread, string> = {
  lost: "Não entendi. Escreva a peça e o tamanho.",
  fail: "Não deu para ler agora.",
  off: "Não deu para ler agora. Use Vendi ou Repor na peça.",
};
/** Para quem ouve a tela: o que foi entendido, sem tirar o foco do campo */
export function sayAloud(said: Said, rows: PieceRow[], errors: readonly string[], notes: readonly Left[], now: Asking): string {
  if (said.kind === "unclear") return notes.length ? notes[0].text : now && now !== "busy" ? UNREAD[now] : "";
  if (said.kind !== "moves") return "";
  const done = said.moves.flatMap((m, i) => {
    const row = rows.find((p) => p.id === m.id);
    const t = row && moveText(m, row);
    return t ? [`${t.title}: ${t.detail}.${errors[i] ? ` ${errors[i]}` : ""}`] : [];
  });
  const asks = said.doubts.map((d) => [d.ask === "key" ? rows.find((p) => p.id === d.id)?.name : "", doubtText(d, rows).question].filter(Boolean).join(". "));
  return [...done, ...asks, ...notes.map((n) => n.text)].join(" ");
}
