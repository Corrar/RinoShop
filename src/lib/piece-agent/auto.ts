import type { PushPayload } from "@/lib/push";
import { salesKnown, stalePieces } from "./next";
import { CUTS, type Cut, type PieceAgent, type PieceFacts } from "./types";

/* ==========================================================================
   O automático de baixar o preço das peças paradas: o que fica gravado em
   Store.pieceAgent, quais peças ele escolhe e quando roda. Puro; o banco e o
   aviso ficam em auto-server.ts.
   ========================================================================== */

/** peças por semana */
export const MAX_AUTO = 20;
/** peças que ele não mexe mais; passando disto, sai a mais antiga da lista */
const MAX_KEPT = 5_000;
/** uma semana, com meio dia de folga: o envio da manhã não sai sempre no mesmo minuto */
const EVERY_MS = 6.5 * 86_400_000;

const isCut = (v: unknown): v is Cut => CUTS.some((c) => c === v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const isDate = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 60;

/** O que está em Store.pieceAgent. Campo estragado vira o padrão: desligado, 20%, nada feito */
export function parseAgent(raw: unknown): PieceAgent {
  const { auto, last, kept } = obj(raw);
  const { on, pct, since } = obj(auto);
  const { at, items } = obj(last);
  const done = (Array.isArray(items) ? items : []).flatMap((x) => {
    const { id, promo } = obj(x);
    return isId(id) && typeof promo === "number" && Number.isInteger(promo) && promo > 0 ? [{ id, promo }] : [];
  });
  return {
    auto: { on: on === true, pct: isCut(pct) ? pct : 20, ...(isDate(since) ? { since } : {}) },
    last: isDate(at) ? { at, items: done.slice(0, MAX_AUTO) } : null,
    kept: keep([], (Array.isArray(kept) ? kept : []).filter(isId)),
  };
}

export const keep = (kept: readonly string[], more: readonly string[]): string[] => [...new Set([...kept, ...more])].slice(-MAX_KEPT);

/** As paradas desta semana, a mais parada primeiro. Loja que registra vendas há pouco não perde preço sozinha: a peça pode ter vendido sem ninguém marcar */
export const pickAuto = (facts: readonly PieceFacts[], agent: PieceAgent): string[] => (!salesKnown(facts) ? [] : stalePieces(facts, agent.kept).slice(0, MAX_AUTO).map((p) => p.id));

/** Ligado, e já faz uma semana da última vez e de quando ligou? */
export const autoDue = ({ auto, last }: PieceAgent, now: Date): boolean => auto.on && [auto.since, last?.at].every((at) => !at || now.getTime() - Date.parse(at) >= EVERY_MS);

export const autoPush = (store: { id: string; name: string }, count: number): PushPayload => ({
  title: `Baixei o preço de ${count} ${count === 1 ? "peça parada" : "peças paradas"}`,
  body: `${store.name}. Toque para ver ou desfazer.`,
  url: "/painel/produtos",
  tag: `vitraa-pecas-${store.id}`,
  quiet: true,
  calm: true,
});
