import { STALE_DAYS, type Doubt, type Move, type MovesDone, type NextStep, type PieceFacts, type Said } from "@/lib/piece-agent/types";
import { STALE_FILTER, restockIdOf } from "@/lib/piece-agent/links";
import type { VariantKey } from "@/lib/variants";
import { keyText, nameIn, soldNow, type PieceRow, type PieceTab } from "../list";

/* ==========================================================================
   O ajudante na lista "Peças": o que o cartão mostra e o que se diz depois.
   Regras puras, sem React.
   ========================================================================== */

/* ---------------------------- um cartão por vez ---------------------------- */

/** "Agora não" vale 7 dias */
export const HIDE_MS = 7 * 86_400_000;
const MAX_HIDDEN = 30;
/** `mark` do cartão → até quando fica escondido, e quantas peças ele dizia */
export type Hidden = Record<string, { until: number; n?: number }>;

/** O que está guardado no aparelho, sem o que já venceu */
export function cleanHidden(raw: unknown, now: number): Hidden {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const live = Object.entries(raw as Record<string, { until?: unknown; n?: unknown } | null>).flatMap(([mark, h]) =>
    typeof h?.until === "number" && h.until > now ? [[mark, { until: h.until, ...(typeof h.n === "number" && { n: h.n }) }] as const] : [],
  );
  return Object.fromEntries(live.slice(-MAX_HIDDEN));
}
export const hide = (hidden: Hidden, { mark, count }: NextStep, now: number): Hidden => ({ ...hidden, [mark]: { until: now + HIDE_MS, ...(count && { n: count }) } });
/** Dispensado vale os 7 dias, com uma peça a mais ou a menos. Só volta antes se dobrar: aí é outra situação */
function isHidden(hidden: Hidden, { mark, count }: NextStep): boolean {
  const h = hidden[mark];
  return Boolean(h) && !(h.n && count && count >= h.n * 2);
}

/** Repor só serve para a peça que está na lista e conta quantidade: sob encomenda e combo, a folha recusaria */
const canRestock = (p: PieceRow | undefined) => Boolean(p) && p!.kind !== "none";
/** O próximo que vale mostrar */
export const firstStep = (steps: readonly NextStep[], hidden: Hidden, rows: readonly PieceRow[]): NextStep | null =>
  steps.find((s) => !isHidden(hidden, s) && !("open" in s.go && s.go.open === "restock" && !canRestock(byId(rows, s.go.id)))) ?? null;

const byId = (rows: readonly PieceRow[], id: string) => rows.find((p) => p.id === id);

/* ---------------------------- as paradas ---------------------------- */

/** Peça parada na folha "Baixar o preço": há quantos dias nada acontece com ela, e o preço cheio em centavos */
export type Quiet = { id: string; days: number; price: number };

/** Só o que a folha usa vai para o aparelho */
export function quietOf(steps: readonly NextStep[], facts: readonly PieceFacts[]): Quiet[] {
  const ids = steps.flatMap((s) => ("open" in s.go && s.go.open === "stale" ? s.go.ids : []));
  return ids.flatMap((id) => {
    const f = facts.find((x) => x.id === id);
    return f ? [{ id, days: Math.min(f.age, f.lastSold ?? Infinity, f.restocked ?? Infinity), price: f.price }] : [];
  });
}
/** A folha que o endereço pede (lib/piece-agent/links.ts), e a aba em que a peça está; null = só a lista */
export type Start = { kind: "restock"; id: string } | { kind: "stale" };
export function openFrom(filtro: unknown, rows: readonly PieceRow[], quiet: readonly Quiet[]): { open: Start; tab: PieceTab } | null {
  if (filtro === STALE_FILTER && quiet.length) return { open: { kind: "stale" }, tab: "venda" };
  const id = restockIdOf(filtro);
  const p = id === null ? undefined : byId(rows, id);
  return p && canRestock(p) ? { open: { kind: "restock", id: p.id }, tab: soldNow(p) ? "vendidas" : "venda" } : null;
}

/**
 * As desmarcadas que o automático não pode mexer. Só com ele ligado: elas também saem do aviso das paradas, e quem baixa
 * umas hoje e deixa as outras para depois não pode perder as outras
 */
export const skippedOf = (auto: boolean, off: ReadonlySet<string>): string[] => (auto ? [...off] : []);
/** O que o automático faz. `waits` = a loja ainda não marca vendas há tempo bastante, e ele não baixa nada até lá */
export const autoText = (pct: number, waits?: boolean): string => `${pct}% nas peças paradas há ${STALE_DAYS} dias.${waits ? ` Começa quando a loja tiver ${STALE_DAYS} dias de vendas marcadas.` : ""}`;
export const daysText = (n: number) => `há ${n} ${n === 1 ? "dia" : "dias"}`;

/* ---------------------------- a frase ---------------------------- */

/** Dá para mostrar: tem o que confirmar ou perguntar, e toda peça está na lista */
export function readable(said: Said, rows: readonly PieceRow[]): boolean {
  if (said.kind !== "moves" || !(said.moves.length + said.doubts.length)) return false;
  return said.moves.every((m) => byId(rows, m.id)) && said.doubts.every((d) => (d.ask === "piece" ? d.ids.length > 0 && d.ids.every((id) => byId(rows, id)) : d.keys.length > 0 && byId(rows, d.id)));
}

/** A tecla Buscar nunca confirma: vai ao botão ou às opções do cartão ("next"), ou pede para entender a frase ("ask") */
export const enterDoes = (said: Said): "next" | "ask" | null => (said.kind === "moves" ? "next" : said.kind === "unclear" ? "ask" : null);

/** O envio deste cartão: `what` = o que será confirmado; `key` = para o servidor não aplicar duas vezes */
export type Sent = { what: string; key: string };
/** Tentar de novo leva a mesma chave: a resposta pode ter se perdido depois de gravar. Mudou o que será confirmado, é outra */
export function cardKey(was: Sent | null, moves: readonly Move[], make: () => string): Sent {
  const what = JSON.stringify(moves);
  return was?.what === what ? was : { what, key: make() };
}

/** `lost` = leu e não entendeu; `fail` = não deu agora, e tentar de novo pode dar; `off` = hoje não lê mais */
export type Unread = "lost" | "fail" | "off";
/** A resposta da rota que lê a frase difícil. Só diz que não entendeu quando alguém leu */
export function answerOf(json: unknown, rows: readonly PieceRow[]): Said | Unread {
  const { said, off } = (json ?? {}) as { said?: Said; off?: boolean };
  if (off) return "off";
  if (said?.kind === "unclear") return "lost";
  return said && (said.kind === "search" || readable(said, rows)) ? said : "fail";
}

/** A pergunta e o nome de cada opção. O que a pessoa já disse não se repete nos botões */
export function doubtText(d: Doubt, rows: readonly PieceRow[]): { question: string; names: string[] } {
  if (d.ask === "piece") return { question: "Qual peça?", names: d.ids.map((id) => byId(rows, id)?.name ?? "") };
  const p = byId(rows, d.id);
  if (!p) return { question: "", names: [] };
  const many = (of: "s" | "c") => new Set(d.keys.map((k) => k[of])).size > 1;
  if (many("s") && !many("c")) return { question: "Qual tamanho?", names: d.keys.map((k) => nameIn(p.sizes, k.s)) };
  if (many("c") && !many("s")) return { question: "Qual cor?", names: d.keys.map((k) => nameIn(p.colors, k.c)) };
  return { question: p.sizes.length ? (p.colors.length ? "Qual tamanho e cor?" : "Qual tamanho?") : "Qual cor?", names: d.keys.map((k) => keyText(p, k)) };
}

/** "Blusa preta, M" */
export const pieceText = (p: PieceRow, key: VariantKey | null) => [p.name, key ? keyText(p, key) : ""].filter(Boolean).join(", ");

function oneDone(m: Move, p: PieceRow): string {
  if (m.do === "sell" || m.do === "add") {
    const what = pieceText(p, m.key);
    const word = m.do === "sell" ? "Vendida" : "Reposta";
    return m.qty > 1 ? `${word}s: ${m.qty} de ${what}` : `${word}: ${what}`;
  }
  const word = m.do === "price" ? "Preço novo" : m.do === "promo" ? (m.promo === null ? "Promoção tirada" : "Em promoção") : m.on ? "De volta à loja" : "Fora da loja";
  return `${word}: ${p.name}`;
}
/** O aviso com "Desfazer" */
export function doneText(moves: readonly Move[], rows: readonly PieceRow[]): string {
  const p = moves.length === 1 ? byId(rows, moves[0].id) : undefined;
  return p ? oneDone(moves[0], p) : moves.length === 1 ? "Mudança feita." : `${moves.length} mudanças feitas.`;
}

/** Baixou o preço das paradas: quantas mudaram e, se alguma ficou de fora, por quê */
export function cutText(r: Pick<MovesDone, "failed">, sent: number): string {
  const n = sent - r.failed.length;
  const done = `${n} ${n === 1 ? "preço baixado" : "preços baixados"}.`;
  return r.failed.length ? `${done} ${r.failed.length} ${r.failed.length === 1 ? "ficou" : "ficaram"} como estava${r.failed.length === 1 ? "" : "m"}: ${r.failed[0].message}` : done;
}

/** O que não deu certo, com o motivo de cada um; null = deu tudo certo */
export function leftOver(moves: readonly Move[], r: MovesDone): { moves: Move[]; errors: string[] } | null {
  const failed = r.failed.filter((f) => moves[f.index]);
  if (failed.length) return { moves: failed.map((f) => moves[f.index]), errors: failed.map((f) => f.message) };
  // recusa geral: o motivo aparece uma vez só
  return r.ok ? null : { moves: [...moves], errors: moves.map((_, i) => (i ? "" : (r.message ?? "Não deu certo. Tente de novo."))) };
}
