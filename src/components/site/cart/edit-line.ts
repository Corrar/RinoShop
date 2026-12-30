import { addLine, type StoredLine } from "@/lib/cart";
import type { MeasureUnit } from "@/lib/measure";

export type LineInput = { productId: string; qty: number; note: string; options?: string[]; answers?: Record<string, string>; amount?: number; /** medida do `amount` */ unit?: MeasureUnit; /** quantos havia para montar */ steps?: number };

/** "Editar" da sacola: a linha dá lugar às escolhas novas, no mesmo lugar da lista (igual a outra: as duas se juntam) */
export function replaceLine(lines: StoredLine[], key: string, it: LineInput): StoredLine[] {
  const at = lines.findIndex((l) => l.key === key);
  const rest = lines.filter((l) => l.key !== key);
  const next = addLine(rest, it.productId, it.qty, it.note, it.options, it.answers, it.amount, it.unit, it.steps);
  // a linha já não está lá (dois toques em "Salvar"): somar com a que ficou dobraria a quantidade
  if (at === -1 && next.length === rest.length) return lines;
  if (at === -1 || next.length === rest.length) return next;
  const line = next[next.length - 1];
  return [...rest.slice(0, at), line, ...rest.slice(at)];
}
