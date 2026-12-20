/** Vagas dos destaques: quantos cabem por dia e a próxima data com vaga. */

const DAY = 86_400_000;

export type AdSpan = { startsAt: Date; endsAt: Date };

/** Vagas livres no dia mais cheio do período [start, end) */
export function remainingSlots(spans: AdSpan[], maxActive: number, start: Date, end: Date) {
  let peak = 0;
  for (let t = start.getTime(); t < end.getTime(); t += DAY) {
    const dayEnd = Math.min(t + DAY, end.getTime());
    const n = spans.filter((p) => p.startsAt.getTime() < dayEnd && p.endsAt.getTime() > t).length;
    if (n > peak) peak = n;
  }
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
