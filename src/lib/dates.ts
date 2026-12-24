import { DEFAULT_ZONE, ZONE_UTC_HOURS, type StoreZone } from "./store-zone";

/** Rinópolis (America/Sao_Paulo) está em UTC-3 o ano todo desde 2019. */
export const TZ_OFFSET_MS = 3 * 3_600_000;

/* O que é da loja (cupom, selo, relatório) passa o fuso dela; sem `tz`, vale o de Rinópolis */
const offset = (tz: StoreZone) => ZONE_UTC_HOURS[tz] * 3_600_000;

/** "YYYY-MM-DD" no fuso dado */
export function localDayKey(d: Date, tz: StoreZone = DEFAULT_ZONE) {
  return new Date(d.getTime() - offset(tz)).toISOString().slice(0, 10);
}

/** meia-noite do dia `key` no fuso dado */
export function dayStart(key: string, tz: StoreZone = DEFAULT_ZONE) {
  return new Date(new Date(`${key}T00:00:00.000Z`).getTime() + offset(tz));
}

/** último instante (23:59:59,999) do dia `key` no fuso dado */
export function dayEnd(key: string, tz: StoreZone = DEFAULT_ZONE) {
  return new Date(dayStart(key, tz).getTime() + 86_400_000 - 1);
}
