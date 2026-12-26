import type { PhotoRow } from "@/lib/product-photo/rows";

/** linha em edição e a seção que ela tinha quando a edição começou */
export type HeldRow = { key: string; section: string } | null;

/**
 * Agrupa as linhas pela seção. A linha em edição (`held`) continua no grupo onde estava até a
 * pessoa sair dela: trocar de grupo a cada letra recriava o campo e fechava o teclado.
 */
export function groupRows(rows: readonly PhotoRow[], held: HeldRow, noSection = "Cardápio"): [string, PhotoRow[]][] {
  const map = new Map<string, PhotoRow[]>();
  for (const r of rows) {
    const k = (held?.key === r.key ? held.section : r.section).trim() || noSection;
    map.set(k, [...(map.get(k) ?? []), r]);
  }
  return [...map];
}
