import { normalize } from "@/lib/utils";

/** linha em edição e a seção que ela tinha quando a edição começou */
export type HeldRow = { key: string; section: string } | null;

/**
 * Agrupa as linhas pela seção, com o nome como aparece na primeira ("Bebidas" e "bebidas" são a mesma). A linha em
 * edição (`held`) continua no grupo onde estava até a pessoa sair dela: trocar de grupo a cada letra recriava o campo
 * e fechava o teclado.
 */
export function groupRows<R extends { key: string; section: string }>(rows: readonly R[], held: HeldRow = null, noSection = "Cardápio"): [string, R[]][] {
  const map = new Map<string, [string, R[]]>();
  for (const r of rows) {
    const name = (held?.key === r.key ? held.section : r.section).trim() || noSection;
    const k = normalize(name);
    const at = map.get(k);
    if (at) at[1].push(r);
    else map.set(k, [name, [r]]);
  }
  return [...map.values()];
}
