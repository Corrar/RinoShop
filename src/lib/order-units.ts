import { NO_CHOICE, byUnit, unitLines, unitTitle, unitsWithGap } from "./cart";

export { NO_CHOICE, unitTitle, unitsWithGap };

/**
 * As escolhas de um item do pedido, separadas por unidade ("Açaí 1", "Açaí 2"), do mesmo jeito em toda saída:
 * quadro, janela, papel, acompanhamento, avisos e agenda.
 */

type Written = { name: string; id?: unknown; unit?: unknown };
/** `units`: os nomes de todas, gravado só quando alguma ficou sem escolha */
export type UnitItem<T> = { options?: readonly T[]; units?: readonly string[] };

/** `general`: o que é do conjunto (o que vem no combo, um molho só), para mostrar antes. Pedido sem unidades: tudo aí, na ordem gravada. */
export function unitParts<T extends Written>(item: UnitItem<T>): { general: T[]; units: { name: string; options: T[] }[] } {
  const all = [...(item.options ?? [])];
  const { fixed, units, rest } = byUnit(all);
  if (!units.length) return { general: all, units: [] };
  const names = new Set([...(item.units ?? []), ...units.map((u) => u.name)]);
  return { general: [...fixed, ...rest], units: [...names].map((name) => units.find((u) => u.name === name) ?? { name, options: [] }) };
}

/** Uma linha de texto para o conjunto e uma por unidade ("Açaí 1: Tradicional, Granola") */
export const unitLinesOf = (item: UnitItem<Written> & { qty?: number }): string[] => unitLines(item.options ?? [], item.units, item.qty);

/** As escolhas de uma unidade juntas por grupo, na ordem gravada: o nome do grupo aparece uma vez só */
export function byGroup<T>(options: readonly T[], groupOf: (o: T) => string): { group: string; options: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const o of options) groups.set(groupOf(o), [...(groups.get(groupOf(o)) ?? []), o]);
  return [...groups].map(([group, own]) => ({ group, options: own }));
}
