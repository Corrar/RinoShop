import { addDays } from "@/lib/calendar-grid";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";

/**
 * Dia e período em que o cliente prefere ser atendido (prestadores de serviço).
 * É uma preferência, não um agendamento: a loja confirma com o cliente. Gravado no
 * pedido como "AAAA-MM-DD|PERÍODO" (ex.: "2026-12-18|AFTERNOON").
 * Na loja com horário marcado, o mesmo campo guarda a hora: "2026-12-18|09:30".
 */
export const SLOT_PERIODS = [
  { id: "MORNING", label: "Manhã", text: "de manhã" },
  { id: "AFTERNOON", label: "Tarde", text: "à tarde" },
  { id: "EVENING", label: "Noite", text: "à noite" },
  { id: "ANY", label: "Qualquer horário", text: "em qualquer horário" },
] as const;
export type SlotPeriod = (typeof SLOT_PERIODS)[number]["id"];

/** quantos dias à frente o cliente pode escolher (hoje + 13) */
export const SLOT_DAYS_AHEAD = 14;
/** horário marcado (serviço com duração): o calendário mostra o mês e o seguinte (hoje + 59) */
export const BOOKING_DAYS_AHEAD = 60;

const isPeriod = (v: unknown): v is SlotPeriod => SLOT_PERIODS.some((p) => p.id === v);

/** "AAAA-MM-DD" do dia `offset` dias depois de `now`, no fuso das lojas */
export function slotDay(now: Date, offset = 0, tz: StoreZone = DEFAULT_ZONE): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return offset ? addDays(today, offset) : today;
}

const WEEKDAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAY_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dayOf = (day: string) => new Date(`${day}T12:00:00Z`);
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Dias que o cliente pode escolher: "Hoje", "Amanhã", "Qui 18/12"… */
export function slotDays(now = new Date(), tz: StoreZone = DEFAULT_ZONE, count = SLOT_DAYS_AHEAD): { day: string; label: string }[] {
  const today = slotDay(now, 0, tz);
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(today, i);
    return { day, label: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : `${WEEKDAY[dayOf(day).getUTCDay()]} ${ddmm(day)}` };
  });
}

export type ParsedSlot = { day: string; period: SlotPeriod; time?: undefined } | { day: string; time: string; period?: undefined };

/** "HH:MM" de 00:00 a 23:59 (os horários saem do funcionamento, que aceita qualquer minuto) */
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const isTime = (v: unknown): v is string => typeof v === "string" && TIME_RE.test(v);

export function parseSlot(raw: string | null | undefined): ParsedSlot | null {
  if (!raw) return null;
  const [day, rest] = raw.split("|");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "")) return null;
  if (Number.isNaN(dayOf(day).getTime())) return null;
  if (isPeriod(rest)) return { day, period: rest };
  if (isTime(rest)) return { day, time: rest };
  return null;
}

/** minutos desde a meia-noite, agora, no fuso das lojas */
export function minutesNow(now = new Date(), tz: StoreZone = DEFAULT_ZONE): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(now)
    .split(":")
    .map(Number);
  return h * 60 + m;
}

const timeMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** O dia/período (ou a hora) escolhido já passou? */
export function slotPassed(s: ParsedSlot, now = new Date(), tz: StoreZone = DEFAULT_ZONE): boolean {
  if (s.time === undefined) return periodOver(s.day, s.period, now, tz);
  const today = slotDay(now, 0, tz);
  return s.day < today || (s.day === today && timeMinutes(s.time) < minutesNow(now, tz));
}

/** hora em que cada período começa e termina (Noite e "qualquer horário" valem até o fim do dia) */
export const PERIOD_HOURS: Record<SlotPeriod, readonly [number, number]> = { MORNING: [0, 12], AFTERNOON: [12, 18], EVENING: [18, 24], ANY: [0, 24] };

/** O período já acabou? ("Hoje, Manhã" às 21h, ou o dia de ontem numa sacola que passou da meia-noite), no fuso das lojas */
export function periodOver(day: string, period: SlotPeriod, now = new Date(), tz: StoreZone = DEFAULT_ZONE): boolean {
  const today = slotDay(now, 0, tz);
  if (day !== today) return day < today;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= PERIOD_HOURS[period][1];
}

/**
 * Valida o que veio do aparelho: dia entre hoje e o limite, período conhecido e que
 * ainda não acabou. Devolve o valor a gravar, ou null (sem preferência / inválido).
 * `count`: quantos dias valem (horário marcado: BOOKING_DAYS_AHEAD).
 */
export function cleanSlot(raw: unknown, now = new Date(), tz: StoreZone = DEFAULT_ZONE, count = SLOT_DAYS_AHEAD): string | null {
  const s = parseSlot(typeof raw === "string" ? raw : null);
  if (!s) return null;
  if (s.day < slotDay(now, 0, tz) || s.day > slotDay(now, count - 1, tz)) return null;
  if (slotPassed(s, now, tz)) return null;
  return `${s.day}|${s.time ?? s.period}`;
}

/** "45 min", "1h", "1h30" */
function spanText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/**
 * Como se lê: "quinta, 18/12, à tarde" (ou "hoje, de manhã"). Com hora marcada:
 * "amanhã, às 09:30 · com Ana · 1h30".
 */
export function slotText(
  raw: string | null | undefined,
  now = new Date(),
  extra?: { minutes?: number | null; professional?: string | null; tz?: StoreZone },
): string {
  const s = parseSlot(raw);
  if (!s) return "";
  const tz = extra?.tz ?? DEFAULT_ZONE;
  const day =
    s.day === slotDay(now, 0, tz) ? "hoje" : s.day === slotDay(now, 1, tz) ? "amanhã" : `${WEEKDAY_LONG[dayOf(s.day).getUTCDay()]}, ${ddmm(s.day)}`;
  if (s.time === undefined) return `${day}, ${SLOT_PERIODS.find((p) => p.id === s.period)!.text}`;
  const who = extra?.professional?.trim() ? ` · com ${extra.professional.trim()}` : "";
  const long = extra?.minutes && extra.minutes > 0 ? ` · ${spanText(extra.minutes)}` : "";
  return `${day}, às ${s.time}${who}${long}`;
}

/** O pedido tem hora marcada (e não só período)? */
export const isTimedSlot = (raw: string | null | undefined) => parseSlot(raw)?.time !== undefined;

/** slotText de um pedido gravado, com duração e profissional da hora marcada */
export const orderSlotText = (
  o: { preferredSlot: string | null; slotMinutes?: number | null; professionalName?: string | null; tz?: StoreZone },
  now = new Date(),
) => slotText(o.preferredSlot, now, { minutes: o.slotMinutes, professional: o.professionalName, tz: o.tz });

/** O mesmo, sempre com a data ("sábado, 26/12, às 10:00"): para e-mail, que pode ser lido no dia seguinte */
export const orderSlotDateText = (o: Parameters<typeof orderSlotText>[0]) => orderSlotText(o, new Date(0));
