/** O servidor pode responder e a página ainda assim não abrir: depois disto, só no botão */
export const RELOAD_MAX = 3;
/** a contagem recomeça depois deste tempo (outra queda de internet) */
export const RELOAD_WINDOW_MS = 10 * 60_000;

/** Recarregar agora? `saved` é o que ficou guardado na vez anterior ("vezes:quando começou"); `save` é o que guardar */
export function reloadPlan(answered: boolean, saved: string | null, now: number): { reload: false } | { reload: true; save: string } {
  if (!answered) return { reload: false };
  const [times, since] = (saved ?? "").split(":").map(Number);
  const same = times > 0 && since <= now && now - since < RELOAD_WINDOW_MS;
  if (same && times >= RELOAD_MAX) return { reload: false };
  return { reload: true, save: same ? `${times + 1}:${since}` : `1:${now}` };
}
