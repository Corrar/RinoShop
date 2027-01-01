import { localDayKey } from "@/lib/dates";
import type { StoreZone } from "@/lib/store-zone";

/** Folga com data de volta: some da lista das lojas e volta sozinho. Combinado já fechado continua */

export const AWAY_MAX_DAYS = 90;
export const isAway = (until: Date | null | undefined, now: Date): boolean => Boolean(until && until > now);
/** aparece para as lojas agora */
export const listedNow = (p: { available: boolean; awayUntil: Date | null }, now: Date): boolean => p.available && !isAway(p.awayUntil, now);

const plus = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** dias que dá para escolher, no relógio da cidade da pessoa */
export function awayLimits(now: Date, tz: StoreZone): { min: string; max: string } {
  const today = localDayKey(now, tz);
  return { min: plus(today, 1), max: plus(today, AWAY_MAX_DAYS) };
}
