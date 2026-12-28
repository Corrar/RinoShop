import { parseHours } from "./hours";
import { parseMeasure, type MeasureUnit } from "./measure";
import { minutesNow, slotDay, type SlotPeriod } from "./preferred-slot";
import { cleanDuration } from "./service-questions";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { normalize } from "./utils";

/**
 * Horário marcado: a loja de serviço troca a agenda por período (manhã/tarde/noite) por
 * horários exatos, tirados do horário de funcionamento. Pode cadastrar profissionais; sem
 * elas, atende uma pessoa por vez.
 */
export type Professional = { id: string; name: string; days: number[] };
export type Booking = {
  mode: "PERIOD" | "TIME";
  step: 15 | 30 | 60;
  pros: Professional[];
  /** horário marcado: entra confirmado, sem a loja aceitar (ausente = a loja confirma) */
  auto?: true;
  /** o cliente remarca e cancela sozinho até esse tanto de horas antes (ausente = só falando com a loja) */
  changeHours?: ChangeHours;
};

export const CHANGE_HOURS = [2, 6, 12, 24, 48] as const;
export type ChangeHours = (typeof CHANGE_HOURS)[number];
/** o prazo que a tela sugere ao ligar "confirmar sozinho" */
export const SUGGESTED_CHANGE_HOURS: ChangeHours = 12;

export const BOOKING_STEPS = [15, 30, 60] as const;
export const MAX_PROFESSIONALS = 10;
export const PROFESSIONAL_NAME_MAX = 40;
/** o primeiro horário de hoje começa pelo menos esse tanto depois de agora */
export const BOOKING_LEAD_MINUTES = 30;
/** pedido marcado sem duração gravada ocupa esse tempo */
export const DEFAULT_SLOT_MINUTES = 30;

export const BOOKING_TAKEN_MESSAGE = "Esse horário acabou de ser marcado. Escolha outro.";
export const BOOKING_GONE_MESSAGE = "Esse horário não está mais disponível. Escolha outro.";
export const BOOKING_MISSING_MESSAGE = "Escolha o dia e o horário do atendimento antes de enviar.";

const EMPTY: Booking = { mode: "PERIOD", step: 30, pros: [] };
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export function parseBooking(v: unknown): Booking {
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return { ...EMPTY, pros: [] };
    }
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ...EMPTY, pros: [] };
  const o = v as Record<string, unknown>;
  const mode = o.mode === "TIME" ? "TIME" : "PERIOD";
  const step = (BOOKING_STEPS as readonly unknown[]).includes(o.step) ? (o.step as Booking["step"]) : 30;
  const pros: Professional[] = [];
  for (const p of Array.isArray(o.pros) ? o.pros : []) {
    if (pros.length >= MAX_PROFESSIONALS) break;
    if (!p || typeof p !== "object") continue;
    const { id, name, days } = p as Record<string, unknown>;
    if (typeof id !== "string" || !ID_RE.test(id) || pros.some((x) => x.id === id)) continue;
    const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, PROFESSIONAL_NAME_MAX) : "";
    const okDays = [...new Set(Array.isArray(days) ? days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [])].sort();
    if (!clean || okDays.length === 0) continue;
    pros.push({ id, name: clean, days: okDays });
  }
  return {
    mode,
    step,
    pros,
    ...(o.auto === true ? { auto: true as const } : {}),
    ...((CHANGE_HOURS as readonly unknown[]).includes(o.changeHours) ? { changeHours: o.changeHours as ChangeHours } : {}),
  };
}

/** Intervalos de atendimento do dia da semana, em minutos. Turno que vira a madrugada vale até a meia-noite. */
export function openIntervals(openingHours: string | null | undefined, weekday: number): [number, number][] {
  return (parseHours(openingHours)[String(weekday)] ?? [])
    .filter((r): r is [string, string] => Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "string")
    .map(([a, b]): [number, number] => {
      if (a === b) return [0, 24 * 60];
      const start = toMinutes(a);
      const end = toMinutes(b);
      return [start, end <= start ? 24 * 60 : end];
    });
}

/** o maior atendimento que a sacola marca (12 horas) */
export const MAX_BOOKING_MINUTES = 720;

/**
 * A sacola pede mais tempo do que cabe num turno da loja (ou mais de 12h): nenhum dia
 * vai ter horário livre, e a sacola diz isso em vez de "não há horário livre".
 */
export function bookingTooLong(minutes: number, openingHours: string | null | undefined): boolean {
  if (minutes <= 0) return false;
  if (minutes > MAX_BOOKING_MINUTES) return true;
  const longest = Math.max(0, ...[0, 1, 2, 3, 4, 5, 6].flatMap((d) => openIntervals(openingHours, d).map(([a, b]) => b - a)));
  return longest > 0 && minutes > longest;
}

/** Horário marcado só vale com o horário de funcionamento cadastrado */
export function timeBookingOn(b: Booking, openingHours: string | null | undefined): boolean {
  if (b.mode !== "TIME") return false;
  return [0, 1, 2, 3, 4, 5, 6].some((d) => openIntervals(openingHours, d).length > 0);
}

/** Motivo para não salvar a configuração do painel (null = pode) */
export function bookingSaveError(b: Booking, openingHours: string | null | undefined): string | null {
  return b.mode === "TIME" && !timeBookingOn(b, openingHours) ? "Cadastre o horário de funcionamento antes de usar horário marcado." : null;
}

/**
 * Loja fechada agora: a sacola com serviço de duração, na loja com horário marcado, vai
 * mesmo assim (o horário é para depois). Vitrine, sacola e servidor usam a mesma regra.
 */
export type BookingItem = {
  durationMin?: number | null;
  qty: number;
  options?: readonly { minutes?: number }[];
  /** por medida: serviço por hora ocupa as horas pedidas */
  measure?: { unit: MeasureUnit; asked: number } | null;
};

export function bookableWhenClosed(timeBooking: boolean | undefined, items: BookingItem[]): boolean {
  return Boolean(timeBooking) && bookingMinutes(items) > 0;
}

/** Duração do serviço cadastrado; o vendido por hora não pergunta: cada hora é uma hora */
export const serviceMinutes = (p: { durationMin?: number | null; measure?: unknown }): number | null =>
  parseMeasure(p.measure)?.unit === "hora" ? 60 : cleanDuration(p.durationMin);

/** Duração de uma unidade: serviço (por hora, as horas pedidas) + minutos das opções escolhidas (opção só soma em serviço com duração) */
export function lineMinutes(i: Omit<BookingItem, "qty">): number {
  if (!i.durationMin || i.durationMin <= 0) return 0;
  const base = i.measure?.unit === "hora" ? Math.round((i.measure.asked * 60) / 1000) : i.durationMin;
  return base + (i.options ?? []).reduce((s, o) => s + (o.minutes && o.minutes > 0 ? o.minutes : 0), 0);
}

/** Tempo que a sacola ocupa na agenda: só os itens com duração contam */
export function bookingMinutes(items: BookingItem[]): number {
  return items.reduce((sum, i) => sum + lineMinutes(i) * i.qty, 0);
}

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
export const fromMinutes = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/** Em que período um horário cai, para a agenda por período */
export function periodOfTime(hhmm: string): Exclude<SlotPeriod, "ANY"> {
  const m = toMinutes(hhmm);
  return m < 12 * 60 ? "MORNING" : m < 18 * 60 ? "AFTERNOON" : "EVENING";
}

/** Um atendimento já marcado: minutos do dia; pro null ocupa todas as profissionais */
export type Busy = { day: string; start: number; end: number; pro: string | null };

/**
 * De quem é o horário já marcado, no cadastro de agora. Tirar uma profissional e cadastrar de novo muda o id:
 * pelo nome gravado no pedido, os horários continuam sendo dela. Nome igual em duas ocupa as duas.
 */
export function busyPros(id: string | null, name: string | null, pros: readonly Professional[]): (string | null)[] {
  if (!id || pros.some((p) => p.id === id)) return [id];
  const key = normalize(name ?? "");
  const same = key ? pros.filter((p) => normalize(p.name) === key) : [];
  return same.length ? same.map((p) => p.id) : [id];
}

/**
 * Tirar uma profissional e cadastrar de novo na mesma tela: ela fica com o código antigo, pelo nome. É por ele
 * que as folgas e férias dela continuam valendo.
 */
export function keepProIds(next: readonly Professional[], old: readonly Professional[]): Professional[] {
  const gone = old.filter((o) => !next.some((p) => p.id === o.id));
  return next.map((p) => {
    const at = old.some((o) => o.id === p.id) ? -1 : gone.findIndex((o) => normalize(o.name) === normalize(p.name));
    return at < 0 ? p : { ...p, id: gone.splice(at, 1)[0].id };
  });
}

export type FreeTimesOptions = {
  day: string;
  openingHours: string | null | undefined;
  step: number;
  minutes: number;
  busy: Busy[];
  pros: Professional[];
  /** profissional escolhida (null = sem preferência) */
  pro: string | null;
  now?: Date;
  /** fuso da cidade da loja */
  tz?: StoreZone;
};

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** Quem pode atender nesse dia: as profissionais (ou a escolhida), ou a vaga única da loja sem profissionais */
function candidates(o: FreeTimesOptions): (Professional | "none")[] {
  const wd = weekdayOf(o.day);
  if (o.pros.length === 0) return o.pro ? [] : ["none"];
  return o.pros.filter((p) => (!o.pro || p.id === o.pro) && p.days.includes(wd));
}

function isFree(who: Professional | "none", start: number, end: number, busy: Busy[]): boolean {
  return !busy.some((b) => b.start < end && start < b.end && (who === "none" || b.pro === null || b.pro === who.id));
}

/** Os inícios possíveis do dia: dentro do funcionamento, no passo, e depois de agora + folga */
function starts(o: FreeTimesOptions): number[] {
  const now = o.now ?? new Date();
  const tz = o.tz ?? DEFAULT_ZONE;
  const today = slotDay(now, 0, tz);
  if (o.day < today || o.minutes <= 0 || o.step <= 0) return [];
  const min = o.day === today ? minutesNow(now, tz) + BOOKING_LEAD_MINUTES : 0;
  const out: number[] = [];
  for (const [a, b] of openIntervals(o.openingHours, weekdayOf(o.day))) {
    for (let t = a; t + o.minutes <= b; t += o.step) if (t >= min) out.push(t);
  }
  return [...new Set(out)].sort((x, y) => x - y);
}

/** Horários livres do dia, "HH:MM" em ordem */
export function freeTimes(o: FreeTimesOptions): string[] {
  const who = candidates(o);
  if (who.length === 0) return [];
  const busy = o.busy.filter((b) => b.day === o.day);
  return starts(o)
    .filter((t) => who.some((w) => isFree(w, t, t + o.minutes, busy)))
    .map(fromMinutes);
}

/**
 * Quem atende nesse horário: a escolhida, ou a primeira livre na ordem do cadastro;
 * "none" na loja sem profissionais; null quando o horário não está livre.
 */
export function pickProfessional(o: FreeTimesOptions & { time: string }): Professional | "none" | null {
  const t = toMinutes(o.time);
  if (!starts(o).includes(t)) return null;
  const busy = o.busy.filter((b) => b.day === o.day);
  return candidates(o).find((w) => isFree(w, t, t + o.minutes, busy)) ?? null;
}
