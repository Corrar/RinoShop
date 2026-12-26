/** Corta no limite sem partir um emoji (a metade que sobra aparece como um quadrado na prévia do link) */
export const cutText = (s: string, max: number) => (s.length > max ? s.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") : s);
