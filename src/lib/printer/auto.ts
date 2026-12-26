/**
 * Impressão automática: quais pedidos ainda precisam sair neste aparelho. Só os que chegaram
 * depois de ligar (senão, ligar imprimiria o quadro inteiro) e que ainda não saíram.
 */
export type AutoState = {
  on: boolean;
  /** hora do servidor em que ligou (ISO) */
  since: string | null;
  /** manter a tela acesa enquanto o painel estiver aberto */
  awake: boolean;
};
export const AUTO_OFF: AutoState = { on: false, since: null, awake: true };

export function cleanAuto(raw: unknown): AutoState {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const since = typeof r.since === "string" && Number.isFinite(Date.parse(r.since)) ? r.since : null;
  return { on: r.on === true && since !== null, since, awake: r.awake !== false };
}

/** ids já impressos neste aparelho (os últimos) */
export const PRINTED_MAX = 400;
export const cleanPrinted = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(-PRINTED_MAX) : []);
export const addPrinted = (list: readonly string[], id: string) => [...list.filter((x) => x !== id), id].slice(-PRINTED_MAX);

/** impressora desligada por dias não despeja pedido velho quando volta */
export const STALE_MS = 12 * 3_600_000;

type Waiting = { id: string; status: string; createdAt: string; acceptedAt: string | null };

export function waitingToPrint<T extends Waiting>(orders: readonly T[], s: AutoState, when: "new" | "accepted", printed: readonly string[], now: number): T[] {
  if (!s.on || !s.since) return [];
  const since = Date.parse(s.since);
  const done = new Set(printed);
  const at = (o: Waiting) => Date.parse(when === "accepted" ? (o.acceptedAt ?? "") : o.createdAt);
  const open = when === "accepted" ? ["ACCEPTED", "READY"] : ["NEW", "ACCEPTED", "READY"];
  return orders
    .filter((o) => open.includes(o.status) && !done.has(o.id) && at(o) >= since && now - at(o) < STALE_MS)
    .sort((a, b) => at(a) - at(b));
}
