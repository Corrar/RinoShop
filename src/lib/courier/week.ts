import { localDayKey } from "@/lib/dates";
import { ZONE_UTC_HOURS, type StoreZone } from "@/lib/store-zone";
import type { DayTerm } from "./types";

/*
 * "Meus dias e horários" do motoboy. Cada código é o dia da semana (0 = domingo) e o período: "5N" = sexta à noite.
 * Serve para avisar das vagas que combinam e para a loja saber quando a pessoa costuma trabalhar. Não bloqueia nada.
 */

export type Shift = "M" | "T" | "N";
/** segunda primeiro, como a pessoa conta a semana */
export const WEEK_DAYS = [
  { day: 1, short: "seg", name: "Segunda" }, { day: 2, short: "ter", name: "Terça" }, { day: 3, short: "qua", name: "Quarta" }, { day: 4, short: "qui", name: "Quinta" },
  { day: 5, short: "sex", name: "Sexta" }, { day: 6, short: "sáb", name: "Sábado" }, { day: 0, short: "dom", name: "Domingo" },
] as const;
/** horas contadas da meia-noite do dia: a noite passa para o dia seguinte */
export const SHIFTS: readonly { key: Shift; name: string; hours: string; text: string; from: number; to: number }[] = [
  { key: "M", name: "Manhã", hours: "6h às 12h", text: "de manhã", from: 6, to: 12 },
  { key: "T", name: "Tarde", hours: "12h às 18h", text: "à tarde", from: 12, to: 18 },
  { key: "N", name: "Noite", hours: "18h às 6h", text: "à noite", from: 18, to: 30 },
];
export const WEEK_CODES: string[] = WEEK_DAYS.flatMap((d) => SHIFTS.map((s) => `${d.day}${s.key}`));

/** Só o que existe, uma vez, na ordem da semana */
export const cleanWeek = (input: unknown): string[] => (Array.isArray(input) ? WEEK_CODES.filter((c) => input.includes(c)) : []);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Os períodos que um trabalho ocupa: os que pegam 2 horas dele ou metade. A madrugada é da noite anterior */
export function jobShifts(d: DayTerm, tz: StoreZone): string[] {
  // no relógio da loja, como se fosse UTC
  const start = Date.parse(d.start) - ZONE_UTC_HOURS[tz] * HOUR, end = Date.parse(d.end) - ZONE_UTC_HOURS[tz] * HOUR;
  const need = Math.min(2 * HOUR, (end - start) / 2);
  const found: string[] = [];
  for (let day = Math.floor(start / DAY) * DAY - DAY; day < end; day += DAY)
    for (const s of SHIFTS)
      if (Math.min(end, day + s.to * HOUR) - Math.max(start, day + s.from * HOUR) >= need) found.push(`${new Date(day).getUTCDay()}${s.key}`);
  return [...new Set(found)];
}

export const jobWeek = (days: DayTerm[], tz: StoreZone): string[] => [...new Set(days.flatMap((d) => jobShifts(d, tz)))];

/** Um dos dias cai no que a pessoa marcou. Nada marcado = não há com o que combinar */
export const matchesWeek = (week: string[], days: DayTerm[], tz: StoreZone): boolean => jobWeek(days, tz).some((c) => week.includes(c));

/** Os códigos de um dia do calendário ("2027-01-09") */
export const shiftsOfDay = (key: string): string[] => SHIFTS.map((s) => `${new Date(`${key}T00:00:00Z`).getUTCDay()}${s.key}`);
/** Hoje e amanhã no relógio da loja */
export const nearDays = (now: Date, tz: StoreZone) => ({ hoje: shiftsOfDay(localDayKey(now, tz)), amanha: shiftsOfDay(localDayKey(new Date(now.getTime() + DAY), tz)) });

const and = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`);

/** "sex a dom à noite; seg de manhã". Vazio = a pessoa não marcou */
export function weekText(week: string[]): string {
  const codes = cleanWeek(week);
  if (codes.length === WEEK_CODES.length) return "todos os dias, em qualquer horário";
  const groups = new Map<string, number[]>();
  WEEK_DAYS.forEach((d, i) => {
    const key = SHIFTS.filter((s) => codes.includes(`${d.day}${s.key}`)).map((s) => s.key).join("");
    if (key) groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  return [...groups]
    .map(([key, days]) => {
      const row = days.length >= 3 && days.at(-1)! - days[0] === days.length - 1;
      const when = days.length === 7 ? "todos os dias" : row ? `${WEEK_DAYS[days[0]].short} a ${WEEK_DAYS[days.at(-1)!].short}` : and(days.map((i) => WEEK_DAYS[i].short));
      return `${when} ${key.length === 3 ? "o dia todo" : and(SHIFTS.filter((s) => key.includes(s.key)).map((s) => s.text))}`;
    })
    .join("; ");
}
