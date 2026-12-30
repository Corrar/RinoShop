import type { AddonGroupData, SentGroup } from "@/lib/addons";
import type { Build } from "@/lib/build";
import { MAX_FLAVOR_CHOICES, MAX_OPTION_CHOICES, type OptionAxis, type OptionGroup } from "@/lib/cart";
import type { ChargeTrade } from "@/lib/charge-mode";
import { centsToInput } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { MAX_VARIANT_QTY, axisGroup, presetSizes, withAxes, type SizePreset, type Variant } from "@/lib/variants";
import { flavorItems, readCharge, type ChargeForm, type ChargeProduct, type FlavorRow } from "../charge/form";

/* ==========================================================================
   "Tamanhos e quantidade" no cadastro da peça. Os tamanhos e as cores saem do
   editor de opções e ficam aqui; quando o preço muda pelo tamanho, os nomes
   ficam na lista de preços e aqui só as quantidades. O id de cada tamanho
   nunca muda: é ele que segura a quantidade. Regras puras, sem React.
   ========================================================================== */

export type GridChoice = OptionGroup["choices"][number];
type Meta = { id: string; name: string };
export type PieceGrid = {
  size: Meta;
  color: Meta;
  sizes: GridChoice[];
  colors: GridChoice[];
  /** quantidade de cada combinação (cellKey); a que falta é 0 */
  qty: Record<string, number>;
  /** a loja já disse quantas tem? Peça antiga só começa a contar quando ela põe a primeira */
  counted: boolean;
};
/** Os tamanhos e as cores que valem agora, venham de onde vierem. `priced`: o eixo que está na lista de preços */
export type AxisLines = { sizes: GridChoice[]; colors: GridChoice[]; priced: OptionAxis | null };

export const cellKey = (s: string, c: string) => `${s}|${c}`;
const listKey = (axis: OptionAxis) => (axis === "size" ? "sizes" : "colors");
const same = (a: string) => normalize(a).trim();
const metaOf = (axis: OptionAxis): Meta => ({ id: axisGroup(axis, []).id, name: axisGroup(axis, []).name });

export const emptyGrid = (): PieceGrid => ({ size: metaOf("size"), color: metaOf("color"), sizes: [], colors: [], qty: {}, counted: false });

const fromVariants = (variants: readonly Variant[]) => Object.fromEntries(variants.map((v) => [cellKey(v.s, v.c), v.q]));

/* ------------------------------ abrir ------------------------------ */

const take = (g: PieceGrid, axis: OptionAxis, group: Pick<OptionGroup, "id" | "name" | "choices">): PieceGrid => ({ ...g, [axis]: { id: group.id, name: group.name }, [listKey(axis)]: group.choices });

/** Peça salva → o preço, os outros grupos de opções e a grade */
export function readPiece(p: ChargeProduct, variants: readonly Variant[], trade: ChargeTrade): { form: ChargeForm; rest: OptionGroup[]; grid: PieceGrid } {
  const read = readCharge({ ...p, options: withAxes(p.options) }, trade);
  let form = read.form;
  let grid: PieceGrid = { ...emptyGrid(), qty: fromVariants(variants), counted: variants.length > 0 };
  const rest: OptionGroup[] = [];
  for (const g of read.rest) {
    if (!g.axis || g.lib) rest.push(g);
    // "G custa mais 10,00" vira o preço de cada tamanho: é onde a loja mexe nele
    else if (g.axis === "size" && (form.mode === "fixed" || form.mode === "from") && !form.fixed.on && (p.price ?? 0) > 0 && g.choices.some((c) => c.price) && !g.choices.some((c) => c.off || c.minutes)) {
      const rows = g.choices.map((c): FlavorRow => ({ id: c.id, name: c.name, price: centsToInput(p.price! + c.price) }));
      form = { ...form, title: g.name, flavorId: g.id, flavorAxis: "size", fixed: { price: "", on: true, rows } };
      grid = { ...grid, size: { id: g.id, name: g.name } };
    } else grid = take(grid, g.axis, g);
  }
  return { form, rest, grid };
}

const listOn = (f: ChargeForm) => (f.mode === "qty" ? f.qty.on : f.mode === "measure" ? f.measure.on : f.mode === "quote" ? false : f.fixed.on);

export function axisLines(g: PieceGrid, form: ChargeForm): AxisLines {
  const priced = form.flavorAxis && listOn(form) ? form.flavorAxis : null;
  const rows = priced ? flavorItems(form).map(({ id, name }): GridChoice => ({ id, name: name.trim(), price: 0 })) : [];
  return { sizes: priced === "size" ? rows : g.sizes, colors: priced === "color" ? rows : g.colors, priced };
}

/* ------------------------------ mexer ------------------------------ */

const idsOf = (list: readonly GridChoice[]) => (list.length ? list.map((x) => x.id) : [""]);
export const qtyAt = (g: PieceGrid, s: string, c: string) => g.qty[cellKey(s, c)] ?? 0;
const clamp = (q: number) => (Number.isFinite(q) ? Math.min(MAX_VARIANT_QTY, Math.max(0, Math.round(q))) : 0);

export const setQty = (g: PieceGrid, s: string, c: string, q: number): PieceGrid => ({ ...g, counted: true, qty: { ...g.qty, [cellKey(s, c)]: clamp(q) } });

export const maxChoices = (axis: OptionAxis, lines: AxisLines) => (lines.priced === axis ? MAX_FLAVOR_CHOICES : MAX_OPTION_CHOICES);

/**
 * Entra um tamanho ou uma cor. O primeiro fica com o que já estava contado sem ele; numa peça nova, tocar no tamanho já
 * diz "tenho um". Nome repetido não entra
 */
export function addChoice(g: PieceGrid, lines: AxisLines, axis: OptionAxis, choice: Meta): PieceGrid {
  const list = g[listKey(axis)];
  const name = choice.name.replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name || list.length >= MAX_OPTION_CHOICES || list.some((x) => same(x.name) === same(name) || x.id === choice.id)) return g;
  const fresh = !lines.sizes.length && !lines.colors.length;
  const qty = { ...g.qty };
  const others = idsOf(axis === "size" ? lines.colors : lines.sizes);
  const at = (id: string, o: string) => (axis === "size" ? cellKey(id, o) : cellKey(o, id));
  if (!list.length)
    for (const o of others) {
      if (qty[at("", o)] !== undefined) qty[at(choice.id, o)] = qty[at("", o)];
      delete qty[at("", o)];
    }
  if (axis === "size" && !lines.colors.length && (g.counted || fresh)) qty[at(choice.id, "")] ??= 1;
  return { ...g, qty, counted: g.counted || fresh, [listKey(axis)]: [...list, { id: choice.id, name, price: 0 }] };
}

export const renameChoice = (g: PieceGrid, axis: OptionAxis, id: string, name: string): PieceGrid => ({ ...g, [listKey(axis)]: g[listKey(axis)].map((x) => (x.id === id ? { ...x, name } : x)) });

const partsOf = (key: string) => key.split("|") as [string, string];
/** Junta as cores (ou os tamanhos) numa coisa só */
function merge(g: PieceGrid, axis: OptionAxis): PieceGrid {
  const qty: Record<string, number> = {};
  for (const [k, q] of Object.entries(g.qty)) {
    const [s, c] = partsOf(k);
    const to = axis === "size" ? cellKey("", c) : cellKey(s, "");
    qty[to] = clamp((qty[to] ?? 0) + q);
  }
  return { ...g, qty, [listKey(axis)]: [] };
}

/** Sai um tamanho ou uma cor, com as unidades dele. A última cor deixa as unidades na peça */
export function removeChoice(g: PieceGrid, axis: OptionAxis, id: string): PieceGrid {
  const left = g[listKey(axis)].filter((x) => x.id !== id);
  const other = g[axis === "size" ? "colors" : "sizes"];
  if (!left.length && other.length) return merge(g, axis);
  const at = axis === "size" ? 0 : 1;
  const next = { ...g, qty: Object.fromEntries(Object.entries(g.qty).filter(([k]) => partsOf(k)[at] !== id)), [listKey(axis)]: left };
  return left.length || other.length ? next : { ...next, qty: {}, counted: false };
}

/** "Desfazer" de quem tirou: volta no lugar dele, com as unidades, sem mexer no que mudou depois */
export function putBack(now: PieceGrid, before: PieceGrid, axis: OptionAxis, id: string): PieceGrid {
  const [was, list] = [before[listKey(axis)], now[listKey(axis)]];
  const index = was.findIndex((x) => x.id === id);
  if (index < 0 || list.some((x) => x.id === id || same(x.name) === same(was[index].name))) return now;
  // era o único: as unidades tinham passado para a peça
  if (!list.length) return { ...now, qty: before.qty, counted: before.counted, [listKey(axis)]: was };
  const at = axis === "size" ? 0 : 1;
  const mine = Object.entries(before.qty).filter(([k]) => partsOf(k)[at] === id);
  return { ...now, qty: { ...now.qty, ...Object.fromEntries(mine) }, [listKey(axis)]: [...list.slice(0, index), was[index], ...list.slice(index)] };
}

/* ------------------------------ o preço muda pelo tamanho ------------------------------ */

/** Depois de "O preço muda pelo tamanho?": os tamanhos vão para a lista de preços, ou voltam dela com os mesmos ids */
export function followPrice(before: ChargeForm, after: ChargeForm, g: PieceGrid): { form: ChargeForm; grid: PieceGrid } {
  const [was, on] = [listOn(before), listOn(after)];
  if (was === on || before.mode !== after.mode || after.mode === "qty" || after.mode === "quote") return { form: after, grid: g };
  const part = after.mode === "measure" ? "measure" : "fixed";
  const { rows, price } = after[part];
  if (!on) {
    if (!before.flavorAxis) return { form: after, grid: g };
    const { flavorAxis, ...form } = after;
    const list = flavorItems(before).map(({ id, name, minutes }): GridChoice => ({ id, name: name.trim(), price: 0, ...(minutes ? { minutes } : {}) }));
    return { form, grid: { ...g, [flavorAxis!]: { id: before.flavorId, name: before.title ?? metaOf(flavorAxis!).name }, [listKey(flavorAxis!)]: list } };
  }
  const named = rows.filter((r) => r.name.trim());
  // preço que mudava por outra coisa ("Modelo"): volta como era
  if (named.length && !named.some((r) => g.sizes.some((x) => x.id === r.id))) return { form: after, grid: g };
  const old = new Map(rows.map((r) => [r.id, r.price]));
  const next = g.sizes.map((x): FlavorRow => ({ id: x.id, name: x.name, price: old.get(x.id)?.trim() || before[part].price || price, ...(x.minutes ? { minutes: x.minutes } : {}) }));
  return { form: { ...after, title: g.size.name, flavorId: g.size.id, flavorAxis: "size", [part]: { ...after[part], rows: next.length ? next : rows } }, grid: g };
}

/* ------------------------------ o que vai para o servidor ------------------------------ */

/** Os grupos de tamanho e de cor para Product.options (o que está na lista de preços já vai por ela) */
export function axisGroups(g: PieceGrid, form: ChargeForm): OptionGroup[] {
  const { priced } = axisLines(g, form);
  return (["size", "color"] as const).flatMap((axis) => {
    const list = g[listKey(axis)];
    if (axis === priced || !list.length) return [];
    // contando, quem diz se acabou é a quantidade
    const choices = list.map((c) => ({ ...c, name: c.name.trim(), ...(g.counted ? { off: false } : {}) })) as GridChoice[];
    return [{ ...axisGroup(axis, []), ...g[axis], choices }];
  });
}

/** null = a peça não tem tamanho nem cor, ou a loja ainda não disse quantas tem */
export const gridVariants = (g: PieceGrid, lines: AxisLines): Variant[] | null =>
  !g.counted || (!lines.sizes.length && !lines.colors.length) ? null : idsOf(lines.sizes).flatMap((s) => idsOf(lines.colors).map((c) => ({ s, c, q: qtyAt(g, s, c) })));
export const gridTotal = (g: PieceGrid, lines: AxisLines): number => (gridVariants(g, lines) ?? []).reduce((n, v) => n + v.q, 0);

export function gridError(lines: AxisLines): string | null {
  for (const axis of ["size", "color"] as const) {
    if (axis === lines.priced) continue;
    const names = lines[listKey(axis)].map((x) => same(x.name));
    if (names.some((n) => !n)) return `Dê um nome a cada ${axis === "size" ? "tamanho" : "cor"}.`;
    const twice = names.findIndex((n, i) => names.indexOf(n) !== i);
    if (twice >= 0) return `“${lines[listKey(axis)][twice].name.trim()}” está repetido.`;
  }
  return null;
}

/* ------------------------------ outros caminhos ------------------------------ */

/** Rascunho que voltou: o que a loja não tinha mexido segue o banco (um pedido pode ter baixado); o digitado fica */
export const restoreGrid = (draft: PieceGrid, from: readonly Variant[], now: readonly Variant[]): PieceGrid => {
  const [was, is] = [fromVariants(from), fromVariants(now)];
  return { ...draft, qty: Object.fromEntries(Object.entries(draft.qty).map(([k, q]) => [k, q === was[k] && is[k] !== undefined ? is[k] : q])) };
};

/** Grupo "Tamanho" ou "Cor" que apareceu no editor de opções (conserto do conferente): vem para a grade */
export function absorb(g: PieceGrid, options: readonly SentGroup[], form: ChargeForm): { grid: PieceGrid; options: SentGroup[] } {
  const { priced } = axisLines(g, form);
  const marked = withAxes(options.filter((o) => !o.lib && o.choices?.length));
  let grid = g;
  const left = options.filter((o) => {
    const axis = marked.find((m) => m.id === o.id)?.axis;
    if (!axis || o.lib || axis === priced || grid[listKey(axis)].length) return true;
    grid = take(grid, axis, marked.find((m) => m.id === o.id)!);
    return false;
  });
  return { grid, options: left };
}

/** O grupo "Tamanho" que vem dos adicionais da loja: para ter quantidade, ele passa a ser só desta peça. null = não há */
export function takeLinked(g: PieceGrid, options: readonly SentGroup[], library: readonly AddonGroupData[], form: ChargeForm): { grid: PieceGrid; options: SentGroup[] } | null {
  const loose = options.map((o): SentGroup => {
    const mine = o.lib ? library.find((l) => l.id === o.lib) : undefined;
    return mine ? { id: mine.id, name: mine.name, min: mine.min, max: mine.max, choices: mine.choices } : o;
  });
  const { grid, options: left } = absorb(g, loose, form);
  if (grid === g) return null;
  const meta = (axis: OptionAxis) => (grid[axis] === g[axis] ? grid[axis] : metaOf(axis));
  return { grid: { ...grid, size: meta("size"), color: meta("color") }, options: options.filter((o) => left.some((l) => l.id === (o.lib ?? o.id))) };
}

/** A lista de tamanhos prontos que combina com a peça; peça sem tamanho segue o ramo da loja */
export function sizeSetFor(sizes: readonly Pick<GridChoice, "name">[], categorySlug: string): SizePreset {
  const hits = (p: SizePreset) => sizes.filter((x) => p.sizes.some((y) => same(y.name) === same(x.name))).length;
  const start = presetSizes.find((p) => p.id === (categorySlug === "calcados" ? "calcado" : "letras"))!;
  return presetSizes.filter((p) => p.id !== "unico").reduce((best, p) => (hits(p) > hits(best) ? p : best), start);
}

/** O conserto pôs preço em cada tamanho: os que a peça já tinha seguem com o mesmo id, e a quantidade com eles */
export function adoptPrices(form: ChargeForm, g: PieceGrid): ChargeForm {
  if (!form.fixed.on || form.flavorAxis || (form.mode !== "fixed" && form.mode !== "from") || !/^(tamanhos?|numera[cç][aã]o|n[uú]mero)$/i.test(form.title?.trim() ?? "")) return form;
  return { ...form, flavorAxis: "size", fixed: { ...form.fixed, rows: form.fixed.rows.map((r) => ({ ...r, id: g.sizes.find((x) => same(x.name) === same(r.name))?.id ?? r.id })) } };
}

/**
 * O conserto do conferente nos campos da peça: tamanho e cor vão para a grade. No kit que o cliente monta eles ficam
 * nas opções: na grade, uma escolha seria uma peça, e a montagem deixaria de valer
 */
export function placeFix(g: PieceGrid, next: { form: ChargeForm; options: SentGroup[]; build: Build | null }): { form: ChargeForm; grid: PieceGrid; options: SentGroup[] } {
  if (next.build) return { form: next.form, grid: g, options: next.options };
  const form = adoptPrices(next.form, g);
  return { form, ...absorb(g, next.options, form) };
}

type PriceRow = ChargeForm["fixed"]["rows"][number];
type Gone = { row: PriceRow; at: number; units: number };
/** Tirou da lista de preços um tamanho (ou cor) que ainda tinha peças */
export function pricedGone(before: ChargeForm, after: ChargeForm, g: PieceGrid): Gone | null {
  if (!before.flavorAxis || !before.fixed.on || !after.fixed.on) return null;
  const at = before.fixed.rows.findIndex((r) => !after.fixed.rows.some((x) => x.id === r.id));
  if (at < 0) return null;
  const { id } = before.fixed.rows[at];
  const units = Object.entries(g.qty).reduce((n, [key, q]) => (key.split("|")[before.flavorAxis === "size" ? 0 : 1] === id ? n + q : n), 0);
  return units ? { row: before.fixed.rows[at], at, units } : null;
}
export const backRow = (f: ChargeForm, { row, at }: Gone): ChargeForm =>
  f.fixed.rows.some((r) => r.id === row.id) ? f : { ...f, fixed: { ...f.fixed, rows: [...f.fixed.rows.slice(0, at), row, ...f.fixed.rows.slice(at)] } };
