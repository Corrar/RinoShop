import type { CartProduct, ChosenOption, OptionAxis, OptionGroup, StoredLine } from "./cart";
import { normalize } from "./utils";
import type { Variant, VariantKey } from "./variants";
import type { StoreKind } from "./verticals";

/* ==========================================================================
   Quantidade por tamanho e cor na ficha e na sacola (Modo Roupas): o que
   acabou, quanto ainda cabe e o texto de cada caso. Regras puras; usam os
   grupos já lidos (CartProduct.options). Peça sem `variants`: nada muda.
   Este arquivo só pega TIPOS de lib/cart.ts, que usa soldVariant.
   ========================================================================== */

type Piece = Pick<CartProduct, "options" | "variants">;

export const axisOf = (options: readonly OptionGroup[] | undefined, axis: OptionAxis): OptionGroup | null => options?.find((g) => g.axis === axis) ?? null;
const pickedIn = (g: OptionGroup | null, picked: readonly string[]) => g?.choices.find((c) => picked.includes(c.id)) ?? null;
const units = (variants: readonly Variant[], s: string | null, c: string | null) => variants.reduce((n, v) => n + ((s === null || v.s === s) && (c === null || v.c === c) ? v.q : 0), 0);

/** A variação escolhida; null = a peça não tem quantidade por tamanho, ou falta escolher */
export function bagKey(p: Piece, picked: readonly string[] = []): VariantKey | null {
  if (!p.variants?.length) return null;
  const [size, color] = [axisOf(p.options, "size"), axisOf(p.options, "color")];
  const [s, c] = [pickedIn(size, picked), pickedIn(color, picked)];
  return (!size && !color) || (size && !s) || (color && !c) ? null : { s: s?.id ?? "", c: c?.id ?? "" };
}

/** Unidades da variação escolhida (null = sem controle por tamanho, ou falta escolher) */
export function unitsOf(p: Piece, picked: readonly string[] = []): number | null {
  const key = bagKey(p, picked);
  return key && units(p.variants!, key.s, key.c);
}

/** Quantas ainda cabem na sacola: as da variação menos o que as outras linhas dela já usam (`except` = a linha em edição) */
export function roomFor(p: Piece & { id: string }, picked: readonly string[], lines: readonly StoredLine[], except?: string | null): number | null {
  const key = bagKey(p, picked);
  if (!key) return null;
  const used = lines.reduce((n, l) => {
    const k = l.productId === p.id && l.key !== except ? bagKey(p, l.options) : null;
    return k && k.s === key.s && k.c === key.c ? n + l.qty : n;
  }, 0);
  return Math.max(0, units(p.variants!, key.s, key.c) - used);
}

/** Aberta com um tamanho no filtro da vitrine: ele já vem marcado, se esta peça tem */
export function openWith(p: Piece, size: string | null): string[] {
  const said = size && normalize(size).trim();
  const mine = said ? axisOf(p.options, "size")?.choices.find((c) => normalize(c.name).trim() === said) : null;
  return mine && !soldIds(p, []).has(mine.id) ? [mine.id] : [];
}

/** O que acabou nesta escolha: `what` abre a frase ("O tamanho M"), `ids` = o que precisa ser escolhido de novo */
export type SoldVariant = { what: string; ids: string[]; again: "outro" | "outra" };
/** null = ainda tem, ou a peça não controla por tamanho */
export function soldVariant(p: Piece, picked: readonly string[] = []): SoldVariant | null {
  const key = bagKey(p, picked);
  if (!key || units(p.variants!, key.s, key.c) > 0) return null;
  const [s, c] = [pickedIn(axisOf(p.options, "size"), picked), pickedIn(axisOf(p.options, "color"), picked)];
  if (c && (!s || (units(p.variants!, null, key.c) <= 0 && units(p.variants!, key.s, null) > 0))) return { what: `A cor ${c.name}`, ids: [c.id], again: "outra" };
  const only = c && units(p.variants!, key.s, null) > 0;
  return { what: `O tamanho ${s!.name}${only ? ` (${c.name})` : ""}`, ids: [s!.id], again: "outro" };
}
/** O que dizer quando a escolha acabou (null = ainda tem): o tamanho ou, sem nenhuma unidade, a peça */
export function soldNotice(p: Piece & { name: string }, picked: readonly string[]): string | null {
  const sold = soldVariant(p, picked);
  if (!sold) return null;
  return units(p.variants!, null, null) > 0 ? soldText(sold, p.name) : `${p.name} acabou de sair. Tire da sacola.`;
}
/** O aviso da sacola e a recusa do pedido: o mesmo texto */
export const soldText = (sold: Pick<SoldVariant, "what" | "again">, name: string) => `${sold.what} de ${name} acabou de sair. Escolha ${sold.again} ou tire da sacola.`;

/** Ids que não dão para escolher: a cor sem nenhuma unidade e o tamanho sem unidade na cor marcada (sem cor marcada, em nenhuma) */
export function soldIds(p: Piece, picked: readonly string[]): Set<string> {
  const out = new Set<string>();
  if (!p.variants?.length) return out;
  const [size, color] = [axisOf(p.options, "size"), axisOf(p.options, "color")];
  const c = pickedIn(color, picked)?.id ?? null;
  for (const x of color?.choices ?? []) if (units(p.variants, null, x.id) <= 0) out.add(x.id);
  for (const x of size?.choices ?? []) if (units(p.variants, x.id, c) <= 0) out.add(x.id);
  return out;
}

const ASKS = /^(tamanhos?|numera[cç][aã]o|n[uú]mero|cor(es)?)$/i;
/** A peça já pergunta o tamanho ou a cor: a observação não sugere os dois */
export const asksSize = (p: { options: readonly OptionGroup[]; asks?: readonly { key: string }[] }) =>
  p.options.some((g) => g.axis || ASKS.test(g.name.trim())) || Boolean(p.asks?.some((a) => ASKS.test(a.key)));

/** Peça de uma unidade só (roupa com estoque e no máximo uma variação): vendeu, não volta */
export const onePiece = (kind: StoreKind, p: { stock: number | null; options: readonly OptionGroup[]; variants?: readonly Variant[] | null }) =>
  kind === "fashion" && p.stock != null && (p.variants?.length ? p.variants.length === 1 : !asksSize(p));

/** Os grupos na ordem da ficha: a cor primeiro, porque ela muda os tamanhos. "Único" não é pergunta */
export const isOnlySize = (g: OptionGroup) => g.axis === "size" && g.choices.length === 1 && /^([uú]nico|tamanho [uú]nico)$/i.test(g.choices[0].name.trim());
export function axesFirst(groups: readonly OptionGroup[]): OptionGroup[] {
  const axes = [axisOf([...groups], "color"), axisOf([...groups], "size")].filter((g): g is OptionGroup => g !== null);
  return axes.length ? [...axes, ...groups.filter((g) => !g.axis)] : [...groups];
}

/** O que o cliente escolheu, do jeito que se lê: o tamanho na frente e com nome ("Tamanho M"), porque só a letra não diz o que é */
export function sayAxes<C extends Pick<ChosenOption, "id" | "name">>(options: readonly OptionGroup[] | undefined, chosen: readonly C[]): C[] {
  const size = axisOf(options, "size");
  const is = (c: C) => Boolean(size?.choices.some((x) => x.id === c.id));
  const say = (c: C) => (/^tam/i.test(c.name) || /^[uú]nico$/i.test(c.name) ? c : { ...c, name: `Tamanho ${c.name}` });
  return [...chosen.filter(is).map(say), ...chosen.filter((c) => !is(c))];
}
/** O nome do grupo na frente da escolha, menos quando ela já diz: "Tamanho 38", e não "Numeração: Tamanho 38" */
export const groupToSay = (o: Pick<ChosenOption, "group" | "name">): string => (/^(tamanhos?|numera[cç][aã]o|n[uú]mero)$/i.test(o.group.trim()) && /^tamanho /i.test(o.name) ? "" : o.group);

/** "Tamanho M, Azul, Embrulho" */
export const choicesText = (options: readonly OptionGroup[] | undefined, chosen: readonly Pick<ChosenOption, "id" | "name">[]): string => sayAxes(options, chosen).map((c) => c.name).join(", ");
