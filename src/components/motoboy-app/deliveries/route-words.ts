import { distanceText } from "@/lib/distance";

/** Os dois trechos do pedido novo, na ordem do caminho. null = falta um deles */
export function legsText(before: number | null, after: number | null): [string, string][] | null {
  const [a, b] = [before, after].map((m) => (m === null ? null : distanceText(m / 1000)));
  return a && b ? [[a, "até a loja"], [b, "da loja até o cliente"]] : null;
}
