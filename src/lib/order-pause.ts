import { DEFAULT_ZONE, type StoreZone } from "./store-zone";

/**
 * Pausar os pedidos pelo app por um tempo: a loja volta a receber sozinha na hora marcada
 * (`pausedUntil`). Sem hora (`null`), fica pausada até o lojista retomar, como antes.
 */
export const PAUSE_OPTIONS = [
  { minutes: 30, label: "30 minutos" },
  { minutes: 60, label: "1 hora" },
  { minutes: 120, label: "2 horas" },
  { minutes: null, label: "Até eu retomar" },
] as const;

export type PauseState = { acceptingOrders: boolean; pausedUntil: Date | null };

export function cleanPauseMinutes(v: unknown): number | null {
  return PAUSE_OPTIONS.some((o) => o.minutes !== null && o.minutes === v) ? (v as number) : null;
}

export function pauseUntil(minutes: number | null, now = new Date()): Date | null {
  return minutes ? new Date(now.getTime() + minutes * 60_000) : null;
}

/** A loja recebe pedidos agora? (pausa com hora marcada que já passou conta como retomada) */
export function acceptingNow(s: PauseState, now = new Date()): boolean {
  return s.acceptingOrders || (s.pausedUntil != null && s.pausedUntil.getTime() <= now.getTime());
}

/** muda quando a loja pausa, retoma ou a pausa com hora marcada vence */
export const pauseKey = (accepting: boolean, until: string | null) => `${accepting ? 1 : 0}|${accepting ? "" : (until ?? "")}`;

/** "volta às 14:40" para a pausa com hora marcada que ainda vale; null nos outros casos */
export function resumeText(s: PauseState, now = new Date(), tz: StoreZone = DEFAULT_ZONE): string | null {
  if (acceptingNow(s, now) || !s.pausedUntil) return null;
  const hhmm = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(s.pausedUntil);
  return `volta às ${hhmm}`;
}

/** A pausa como a página da loja mostra agora (`pausedUntil` em ms): a hora de voltar pode passar com ela aberta */
export function pauseAt(s: { acceptingOrders: boolean; pausedUntil: number | null }, now = new Date(), tz: StoreZone = DEFAULT_ZONE) {
  const state: PauseState = { acceptingOrders: s.acceptingOrders, pausedUntil: s.pausedUntil === null ? null : new Date(s.pausedUntil) };
  return { acceptingOrders: acceptingNow(state, now), pausedLabel: resumeText(state, now, tz) };
}
