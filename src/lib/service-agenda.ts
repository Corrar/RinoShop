/**
 * Agenda simples do prestador: quantos atendimentos cabem em cada período de cada
 * dia da semana. Não é horário marcado: é o limite que impede dez pedidos no mesmo
 * sábado de manhã. A loja continua confirmando cada pedido.
 * Puro (sem servidor); a contagem no banco fica em service-agenda-server.ts.
 */
import { parseSlot, periodOver, slotDays, type SlotPeriod } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";

export const AGENDA_PERIODS = ["MORNING", "AFTERNOON", "EVENING"] as const;
export type AgendaPeriod = (typeof AGENDA_PERIODS)[number];
type Weekday = "0" | "1" | "2" | "3" | "4" | "5" | "6";
export const WEEKDAYS: readonly Weekday[] = ["0", "1", "2", "3", "4", "5", "6"];
export const MAX_PER_PERIOD = 20;

/** { "6": { MORNING: 2 } } — 0 = domingo; período ausente ou 0 = não atende */
export type Agenda = Partial<Record<Weekday, Partial<Record<AgendaPeriod, number>>>>;
/** pedidos já feitos por "AAAA-MM-DD|PERÍODO" (inclui "|ANY") */
export type SlotCounts = Record<string, number>;
export type SlotState = "free" | "full" | "closed";
export type DayAvailability = { day: string; label: string; periods: Record<AgendaPeriod | "ANY", SlotState> };

export const FULL_MESSAGE = "Esse período acabou de lotar. Escolha outro dia ou horário.";
export const CLOSED_MESSAGE = "A loja não atende nesse período. Escolha outro.";

export function parseAgenda(v: unknown): Agenda {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Agenda = {};
  for (const wd of WEEKDAYS) {
    const day = (v as Record<string, unknown>)[wd];
    if (!day || typeof day !== "object" || Array.isArray(day)) continue;
    const clean: Partial<Record<AgendaPeriod, number>> = {};
    for (const p of AGENDA_PERIODS) {
      const n = (day as Record<string, unknown>)[p];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) clean[p] = Math.min(n, MAX_PER_PERIOD);
    }
    if (Object.keys(clean).length) out[wd] = clean;
  }
  return out;
}

export const hasAgenda = (a: Agenda) => WEEKDAYS.some((wd) => AGENDA_PERIODS.some((p) => (a[wd]?.[p] ?? 0) > 0));

/** O miolo de cada período, em minutos: fechar das 8 às 12 já fecha a manhã */
const CORE: Record<AgendaPeriod, readonly [number, number]> = { MORNING: [480, 720], AFTERNOON: [720, 1080], EVENING: [1080, 1320] };
type Span = readonly [number, number];
const covers = (spans: readonly Span[], [from, to]: Span) => {
  let at = from;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) if (a <= at) at = Math.max(at, b);
  return at >= to;
};
/** Os bloqueios do dia tomam o período inteiro? Só conta o pedaço em que a loja abre; sem horário nele, o miolo */
export function periodShut(spans: readonly Span[], period: SlotPeriod, open: readonly Span[]): boolean {
  if (!spans.length) return false;
  if (period === "ANY") return AGENDA_PERIODS.every((p) => periodShut(spans, p, open));
  const [from, to] = CORE[period];
  const attends = open.map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as const).filter(([a, b]) => b > a);
  return (attends.length ? attends : [CORE[period]]).every((s) => covers(spans, s));
}
/** "AAAA-MM-DD|PERÍODO" fechados por bloqueio (closedPeriods, em service-agenda-server.ts) */
export type ClosedPeriods = ReadonlySet<string>;
const NONE: ClosedPeriods = new Set();

const weekdayOf = (day: string) => String(new Date(`${day}T12:00:00Z`).getUTCDay()) as Weekday;

function dayState(a: Agenda, counts: SlotCounts, day: string, now: Date, tz: StoreZone, closed: ClosedPeriods): DayAvailability["periods"] {
  const free = { MORNING: "free", AFTERNOON: "free", EVENING: "free", ANY: "free" } as const;
  if (!hasAgenda(a)) return { ...free };
  const caps = a[weekdayOf(day)] ?? {};
  let total = 0;
  let used = 0;
  const left: AgendaPeriod[] = [];
  const periods = { ...free } as DayAvailability["periods"];
  for (const p of AGENDA_PERIODS) {
    const shut = closed.has(`${day}|${p}`);
    const cap = shut ? 0 : (caps[p] ?? 0);
    // quem já estava marcado num período que fechou não gasta a vaga dos outros
    const n = shut ? 0 : (counts[`${day}|${p}`] ?? 0);
    periods[p] = cap <= 0 ? "closed" : n >= cap ? "full" : "free";
    // período de hoje que já acabou não tem vaga para "qualquer horário"
    if (periodOver(day, p, now, tz)) continue;
    left.push(p);
    total += cap;
    used += n;
  }
  used += counts[`${day}|ANY`] ?? 0;
  periods.ANY = total <= 0 ? "closed" : used >= total ? "full" : "free";
  // "qualquer horário" ocupa uma vaga de algum período: com o dia inteiro cheio, nenhum período sobra
  if (used >= total) for (const p of left) if (periods[p] === "free") periods[p] = "full";
  return periods;
}

/** Os dias que o cliente pode escolher, com o estado de cada período */
export function availability(a: Agenda, counts: SlotCounts, now = new Date(), tz: StoreZone = DEFAULT_ZONE, closed = NONE): DayAvailability[] {
  return slotDays(now, tz).map(({ day, label }) => ({ day, label, periods: dayState(a, counts, day, now, tz, closed) }));
}

/** Motivo para recusar o período escolhido (null = pode) */
export function slotRefusal(a: Agenda, counts: SlotCounts, slot: string | null, now = new Date(), tz: StoreZone = DEFAULT_ZONE, closed = NONE): string | null {
  const s = parseSlot(slot);
  if (!s || s.period === undefined) return null;
  if (closed.has(`${s.day}|${s.period}`)) return CLOSED_MESSAGE;
  if (!hasAgenda(a)) return null;
  const state = dayState(a, counts, s.day, now, tz, closed)[s.period];
  return state === "closed" ? CLOSED_MESSAGE : state === "full" ? FULL_MESSAGE : null;
}
