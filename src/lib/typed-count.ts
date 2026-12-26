/**
 * Quantidade digitada, entre `min` e `max`. null enquanto o campo está vazio ou incompleto: o valor de antes
 * continua valendo. Corrigir o texto a cada tecla não deixava apagar o 3 para escrever 2.
 */
export function typedCount(text: string, min: number, max: number): number | null {
  const n = text.trim() ? Math.floor(Number(text)) : Number.NaN;
  return n >= min ? Math.min(n, Math.max(min, max)) : null;
}
