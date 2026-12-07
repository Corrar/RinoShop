/** Rinópolis (America/Sao_Paulo) está em UTC-3 o ano todo desde 2019. */
export const TZ_OFFSET_MS = 3 * 3_600_000;

/** "YYYY-MM-DD" no fuso de Rinópolis */
export function localDayKey(d: Date) {
  return new Date(d.getTime() - TZ_OFFSET_MS).toISOString().slice(0, 10);
}

/** meia-noite (fuso de Rinópolis) do dia `key` */
export function dayStart(key: string) {
  return new Date(new Date(`${key}T00:00:00.000Z`).getTime() + TZ_OFFSET_MS);
}
