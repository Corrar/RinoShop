import { periodRange, type Period } from "@/lib/courier/earnings-text";

/** Endereço de um período. O de hoje fica sem data: aberto amanhã, mostra amanhã */
export function periodHref(period: Period, day: string, today: string): string {
  const { from, to } = periodRange(period, day);
  return `/motoboy/ganhos?p=${period}${from <= today && today <= to ? "" : `&d=${day}`}`;
}
