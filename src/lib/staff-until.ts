import { dayEnd, dayStart, localDayKey } from "./dates";
import type { StoreZone } from "./store-zone";

/** "Até quando?" da equipe: a data para acabar, no relógio da loja. Serve no servidor e nas telas. */
export const UNTIL_MAX_DAYS = 90;
export const UNTIL_ERROR = "Escolha um dia entre hoje e daqui a 90 dias.";

const DAY = 86_400_000;
const addDays = (key: string, n: number) => new Date(new Date(`${key}T00:00:00.000Z`).getTime() + n * DAY).toISOString().slice(0, 10);

/** primeiro e último dia que o calendário oferece */
export function untilRange(now: Date, tz: StoreZone): { min: string; max: string } {
  const min = localDayKey(now, tz);
  return { min, max: addDays(min, UNTIL_MAX_DAYS) };
}

/** Último instante do dia escolhido ("AAAA-MM-DD"); null = não é um dia que possa ser escolhido */
export function untilEnd(day: string, now: Date, tz: StoreZone): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const at = new Date(`${day}T00:00:00.000Z`);
  // 31 de fevereiro vira março no JavaScript: a volta tem de dar o mesmo dia
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) return null;
  const { min, max } = untilRange(now, tz);
  return day < min || day > max ? null : dayEnd(day, tz);
}

/** "hoje", "amanhã" ou "domingo, 10/01"; com a hora quando não é o fim do dia: "hoje, 1h" */
export function untilText(end: Date, now: Date, tz: StoreZone): string {
  const key = localDayKey(end, tz);
  const today = localDayKey(now, tz);
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long" }).format(end);
  const day = key === today ? "hoje" : key === addDays(today, 1) ? "amanhã" : `${weekday}, ${key.slice(8)}/${key.slice(5, 7)}`;
  if (end.getTime() === dayEnd(key, tz).getTime()) return day;
  const minutes = Math.floor((end.getTime() - dayStart(key, tz).getTime()) / 60_000);
  return `${day}, ${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`;
}
