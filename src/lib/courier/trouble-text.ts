/** Problema no caminho: quem entrega avisa num toque as lojas com pedido na mão dele. Não conclui, cancela nem troca ninguém */

export const TROUBLES = [
  { key: "TIRE", label: "O pneu furou", said: "o pneu furou" },
  { key: "BIKE", label: "A moto quebrou", said: "a moto quebrou" },
  { key: "RAIN", label: "Parei por causa da chuva", said: "parou por causa da chuva" },
  { key: "CRASH", label: "Sofri um acidente", said: "sofreu um acidente" },
  { key: "OTHER", label: "Outro problema", said: "" },
] as const;
export type TroubleKey = (typeof TROUBLES)[number]["key"];
export const TROUBLE_KEYS = TROUBLES.map((t) => t.key) as [TroubleKey, ...TroubleKey[]];
export const isTroubleKey = (k: unknown): k is TroubleKey => TROUBLES.some((t) => t.key === k);
export const TROUBLE_NOTE_MAX = 120;
/** quem esquece de marcar que resolveu */
export const TROUBLE_HOURS = 6;

/** "o pneu furou"; null = não há aviso valendo */
export function troubleOf(t: { kind: string; note: string | null; at: Date } | null | undefined, now: Date): string | null {
  const kind = t && TROUBLES.find((x) => x.key === t.kind);
  if (!t || !kind || t.at.getTime() <= now.getTime() - TROUBLE_HOURS * 3_600_000) return null;
  return kind.said || t.note;
}
/** O aviso neste pedido: só nos que estavam com a pessoa quando ela avisou */
export const troubleIn = (t: (Parameters<typeof troubleOf>[0] & { orderIds: string[] }) | null | undefined, orderId: string, now: Date): string | null => (t?.orderIds.includes(orderId) ? troubleOf(t, now) : null);
export const troubleLine = (name: string, trouble: string) => `${name} avisou de um problema: ${trouble}`;
