import { CLOSED_WEEK, type OpeningHours } from "@/lib/hours";

/**
 * Próximo turno que o botão "Intervalo" sugere no dia. Nunca devolve abre e fecha iguais: para
 * a loja, esse par quer dizer "aberto 24 horas". Dia que fecha tarde (22h em diante ou de
 * madrugada) recebe um turno antes de abrir; sem espaço no dia, null (o botão não aparece).
 */
export function nextShift(slots: readonly (readonly [string, string])[]): [string, string] | null {
  if (slots.some(([a, b]) => a === b)) return null;
  const sorted = [...slots].sort((x, y) => x[0].localeCompare(y[0]));
  if (!sorted.length) return null;
  const [start, end] = sorted[sorted.length - 1];
  const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;
  const closes = Number(end.slice(0, 2)) || 0;
  if (end > start && closes < 22) return [hour(closes + 1), hour(Math.min(23, closes + 5))];
  const opens = Number(sorted[0][0].slice(0, 2)) || 0;
  return opens >= 13 ? [hour(opens - 5), hour(opens - 1)] : null;
}

/** A semana com o dia trocado. Desligar o último dia fecha a loja todos os dias, em vez de virar "não informado" */
export function withDay(week: OpeningHours, day: number, slots: [string, string][]): OpeningHours {
  const next = Object.fromEntries(Object.entries({ ...week, [String(day)]: slots }).filter(([, s]) => s?.length));
  return Object.keys(next).length ? next : CLOSED_WEEK;
}
