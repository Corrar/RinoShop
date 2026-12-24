/** Vagas dos destaques: quantos cabem por dia e a próxima data com vaga. */

const DAY = 86_400_000;

export type AdSpan = { startsAt: Date; endsAt: Date };

/**
 * Vagas livres no momento mais cheio do período [start, end). O número só sobe quando um destaque
 * começa, então basta olhar esses instantes: um que acaba na hora em que o outro começa usa a mesma
 * vaga, a qualquer hora do dia em que o período comece.
 */
export function remainingSlots(spans: AdSpan[], maxActive: number, start: Date, end: Date) {
  const from = start.getTime();
  const until = end.getTime();
  const instants = [from, ...spans.map((p) => p.startsAt.getTime()).filter((t) => t > from && t < until)];
  const peak = Math.max(...instants.map((t) => spans.filter((p) => p.startsAt.getTime() <= t && p.endsAt.getTime() > t).length));
  return Math.max(0, maxActive - peak);
}

/**
 * Primeiro início (a partir de `from`, de dia em dia, até `maxAheadDays` à
 * frente) em que há vaga em todos os `days` dias. null = lotado até o limite.
 */
export function nextFreeStart(spans: AdSpan[], maxActive: number, from: Date, days: number, maxAheadDays: number) {
  for (let i = 0; i <= maxAheadDays; i++) {
    const start = new Date(from.getTime() + i * DAY);
    if (remainingSlots(spans, maxActive, start, new Date(start.getTime() + days * DAY)) > 0) return start;
  }
  return null;
}
