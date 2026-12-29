import { addDays, type EarningLine } from "@/lib/courier/earnings-text";

export type DayBar = { day: string; cents: number; /** altura, de 0 a 1 */ part: number };

/** O que entrou em cada dia do período. Gasto não entra: a conta do que sobrou fica no resumo. Sem ganho nenhum, vazio */
export function dayBars(from: string, to: string, lines: EarningLine[]): DayBar[] {
  const sum = new Map<string, number>();
  for (const l of lines) if (l.type === "RECEIVED" || l.kind === "INCOME") sum.set(l.day, (sum.get(l.day) ?? 0) + l.cents);
  const top = Math.max(0, ...sum.values());
  if (!top) return [];
  const bars: DayBar[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) bars.push({ day, cents: sum.get(day) ?? 0, part: (sum.get(day) ?? 0) / top });
  return bars;
}
