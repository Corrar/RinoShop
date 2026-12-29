import { byUnit, groupLabel, optionsText, type ChosenOption, type OptionGroup } from "@/lib/cart";

/* Montagem em passos: item que vem mais de um ("Combo 2 açaís") e combo ligado. Contas e textos, sem React.
   Os grupos já chegam repetidos por unidade, com `unit` (lib/combo.ts). */

/** Uma unidade para montar: "Açaí 1" e os grupos dela, com o nome sem a unidade ("Sabor") */
export type UnitStep = { name: string; groups: OptionGroup[] };
type Picked = Readonly<Record<string, readonly string[]>>;

/** Um passo por unidade com o que escolher. Com menos de 2 não há passos: a ficha é a de sempre */
export function unitSteps(options: readonly OptionGroup[]): UnitStep[] {
  const steps = new Map<string, OptionGroup[]>();
  for (const g of options) if (g.unit && !g.fixed) steps.set(g.unit, [...(steps.get(g.unit) ?? []), { ...g, name: groupLabel(g.name, g.unit) }]);
  return steps.size > 1 ? [...steps].map(([name, groups]) => ({ name, groups })) : [];
}

/** O grupo obrigatório que ainda não tem o mínimo */
const lacking = (s: UnitStep, picked: Picked) => s.groups.find((g) => (picked[g.id]?.length ?? 0) < g.min);
/** Já dá para marcar com ✓: nada falta e há o que mostrar (só com opcionais, chegar nela não a deixa pronta) */
export const unitReady = (s: UnitStep, picked: Picked) => !lacking(s, picked) && s.groups.some((g) => (picked[g.id]?.length ?? 0) > 0);

/** O que o botão de baixo faz: mostra o que falta, leva à próxima que a pessoa ainda não viu ou termina */
export type Path = { go: "missing"; at: number; group: string } | { go: "next"; at: number } | { go: "end" };

/** A próxima que a pessoa ainda não viu: a seguinte ou, no fim, a que ficou para trás (-1 = viu todas) */
export function nextUnit(count: number, at: number, seen: readonly number[]): number {
  const left = Array.from({ length: count }, (_, i) => i).filter((i) => !seen.includes(i));
  return left.find((i) => i > at) ?? left[0] ?? -1;
}

export function pathOf(steps: readonly UnitStep[], picked: Picked, at: number, seen: readonly number[]): Path {
  const miss = (i: number): Path | null => {
    const g = lacking(steps[i], picked);
    return g ? { go: "missing", at: i, group: g.id } : null;
  };
  const here = miss(at);
  if (here) return here;
  const next = nextUnit(steps.length, at, seen);
  if (next >= 0) return { go: "next", at: next };
  return steps.map((_, i) => miss(i)).find((m) => m !== null) ?? { go: "end" };
}

/** O que foi escolhido nesta unidade, na ordem da ficha: "Tradicional, Granola" */
export const unitSummary = (s: UnitStep, picked: Picked) => optionsText(s.groups.flatMap((g) => g.choices.filter((c) => picked[g.id]?.includes(c.id))));

/** o id sem a unidade: "m2-granola" e "c0u1-granola" são a mesma escolha */
const bare = (id: string) => id.replace(/^(?:m\d+|c\d+u\d+)/, "");
const shape = (s: UnitStep) => JSON.stringify(s.groups.map((g) => [bare(g.id), g.min, g.max]));

/** A primeira unidade antes desta com os mesmos grupos, de onde dá para repetir (-1 = nenhuma) */
export const twinOf = (steps: readonly UnitStep[], at: number): number => steps.slice(0, at).findIndex((s) => shape(s) === shape(steps[at]));

/** As escolhas de uma unidade na outra: só o que existe nela, até o máximo de cada grupo */
export function repeatPicks(from: UnitStep, to: UnitStep, picked: Picked): Record<string, string[]> {
  const had = new Set(from.groups.flatMap((g) => (picked[g.id] ?? []).map(bare)));
  return Object.fromEntries(to.groups.map((g) => [g.id, g.choices.filter((c) => had.has(bare(c.id))).slice(0, g.max).map((c) => c.id)]));
}

/** As outras com os mesmos grupos, quando esta é a primeira delas e são 3 ou mais: dá para fazer todas iguais de uma vez */
export function likeThis(steps: readonly UnitStep[], at: number): number[] {
  const mine = steps[at] && shape(steps[at]);
  const all = steps.flatMap((s, i) => (shape(s) === mine ? [i] : []));
  return all.length > 2 && all[0] === at ? all.slice(1) : [];
}
export const repeatAll = (steps: readonly UnitStep[], at: number, picked: Picked): Record<string, string[]> =>
  Object.assign({}, ...likeThis(steps, at).map((i) => repeatPicks(steps[at], steps[i], picked)));

/** "Refrigerante lata 2" → ["Refrigerante lata", "2"]: o número fica inteiro mesmo quando o nome é cortado */
export const splitUnit = (name: string): [string, string] => {
  const m = /^(.*\S)\s+(\d+)$/.exec(name);
  return m ? [m[1], m[2]] : [name, ""];
};

/**
 * As escolhas da sacola separadas por unidade; null = item sem unidades. `options` (o cardápio de agora) mostra também a
 * unidade que ficou sem escolha.
 */
export function chosenRows(chosen: readonly ChosenOption[], options: readonly OptionGroup[] = []): { before: string; units: { name: string; text: string }[]; after: string } | null {
  const { fixed, units, rest } = byUnit(chosen);
  const steps = unitSteps(options);
  if (!units.length && !steps.length) return null;
  const said = new Map(units.map((u) => [u.name, optionsText(u.options)]));
  const names = [...new Set([...steps.map((s) => s.name), ...said.keys()])];
  return { before: optionsText(fixed), units: names.map((name) => ({ name, text: said.get(name) || "sem escolhas" })), after: optionsText(rest) };
}
