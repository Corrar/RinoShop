/** O que a loja anota sem hora ocupa a parte do dia inteira, em minutos. Assim cabe no compromisso que a agenda já tem */
export const NOTE_SPAN = { MORNING: [480, 720], AFTERNOON: [720, 1080], EVENING: [1080, 1320] } as const;
export const wholePart = (n: { start: number; end: number }) => Object.values(NOTE_SPAN).some(([a, b]) => n.start === a && n.end === b);

/** O começo e o fim a guardar. `at`: a hora escolhida (null = a parte do dia inteira); `was`: como estava, para mudar só o nome não encurtar */
export function noteSpan(part: keyof typeof NOTE_SPAN, at: number | null, was?: { start: number; end: number }): [number, number] {
  if (at === null) return [...NOTE_SPAN[part]];
  return [at, Math.min(at + (was && !wholePart(was) ? was.end - was.start : 60), 1440)];
}
