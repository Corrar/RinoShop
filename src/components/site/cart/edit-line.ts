import { addLine, type StoredLine } from "@/lib/cart";

export type LineInput = { productId: string; qty: number; note: string; options?: string[]; answers?: Record<string, string>; amount?: number };

/** "Editar" da sacola: a linha dá lugar às escolhas novas, no mesmo lugar da lista (igual a outra: as duas se juntam) */
export function replaceLine(lines: StoredLine[], key: string, it: LineInput): StoredLine[] {
  const at = lines.findIndex((l) => l.key === key);
  const rest = lines.filter((l) => l.key !== key);
  const next = addLine(rest, it.productId, it.qty, it.note, it.options, it.answers, it.amount);
  if (at === -1 || next.length === rest.length) return next;
  const line = next[next.length - 1];
  return [...rest.slice(0, at), line, ...rest.slice(at)];
}
