import { TIMEZONE } from "@/lib/hours";

/**
 * Dia e período em que o cliente prefere ser atendido (prestadores de serviço).
 * É uma preferência, não um agendamento: a loja confirma com o cliente. Gravado no
 * pedido como "AAAA-MM-DD|PERÍODO" (ex.: "2026-12-18|AFTERNOON").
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

const isPeriod = (v: unknown): v is SlotPeriod => SLOT_PERIODS.some((p) => p.id === v);

/** "AAAA-MM-DD" do dia `offset` dias depois de `now`, no fuso das lojas */
export function slotDay(now: Date, offset = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

const WEEKDAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAY_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dayOf = (day: string) => new Date(`${day}T12:00:00Z`);
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Dias que o cliente pode escolher: "Hoje", "Amanhã", "Qui 18/12"… */
export function slotDays(now = new Date()): { day: string; label: string }[] {
  return Array.from({ length: SLOT_DAYS_AHEAD }, (_, i) => {
    const day = slotDay(now, i);
    return { day, label: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : `${WEEKDAY[dayOf(day).getUTCDay()]} ${ddmm(day)}` };
  });
}

export function parseSlot(raw: string | null | undefined): { day: string; period: SlotPeriod } | null {
  if (!raw) return null;
  const [day, period] = raw.split("|");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "") || !isPeriod(period)) return null;
  if (Number.isNaN(dayOf(day).getTime())) return null;
  return { day, period };
}

/** hora em que cada período termina (Noite e "qualquer horário" valem até o fim do dia) */
const PERIOD_END_HOUR: Record<SlotPeriod, number> = { MORNING: 12, AFTERNOON: 18, EVENING: 24, ANY: 24 };

/** O período de hoje já acabou? ("Hoje, Manhã" às 21h), no fuso das lojas */
export function periodOver(day: string, period: SlotPeriod, now = new Date()): boolean {
  if (day !== slotDay(now)) return false;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= PERIOD_END_HOUR[period];
}

/**
 * Valida o que veio do aparelho: dia entre hoje e o limite, período conhecido e que
 * ainda não acabou. Devolve o valor a gravar, ou null (sem preferência / inválido).
 */
export function cleanSlot(raw: unknown, now = new Date()): string | null {
  const s = parseSlot(typeof raw === "string" ? raw : null);
  if (!s) return null;
  if (s.day < slotDay(now) || s.day > slotDay(now, SLOT_DAYS_AHEAD - 1)) return null;
  if (periodOver(s.day, s.period, now)) return null;
  return `${s.day}|${s.period}`;
}

/** Como se lê: "quinta, 18/12, à tarde" (ou "hoje, de manhã") */
export function slotText(raw: string | null | undefined, now = new Date()): string {
  const s = parseSlot(raw);
  if (!s) return "";
  const period = SLOT_PERIODS.find((p) => p.id === s.period)!.text;
  const day =
    s.day === slotDay(now) ? "hoje" : s.day === slotDay(now, 1) ? "amanhã" : `${WEEKDAY_LONG[dayOf(s.day).getUTCDay()]}, ${ddmm(s.day)}`;
  return `${day}, ${period}`;
}
