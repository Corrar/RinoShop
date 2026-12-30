import { parseBuild } from "./build";
import { currentIds, parseOptionGroups, type OptionAxis, type OptionGroup } from "./cart";
import { parseComboItems, soldByAmount } from "./combo";
import { cleanPriceType } from "./price-type";
import { storeKindOf } from "./verticals";

/* ==========================================================================
   Quantidade por tamanho e cor (Modo Roupas). Os tamanhos e as cores são dois
   grupos de Product.options marcados com `axis`; a quantidade de cada
   combinação fica na tabela ProductVariant (lib/variants-server.ts).
   Regras puras: servem na tela e no servidor.
   Desenho: docs/superpowers/specs/2026-12-29-modo-roupas-design.md
   ========================================================================== */

/** Uma combinação: ids das escolhas de tamanho e de cor. "" = a peça não tem este eixo */
export type VariantKey = { s: string; c: string };
export type Variant = VariantKey & { q: number };

export const MAX_VARIANT_QTY = 999;
export const sameVariant = (a: VariantKey, b: VariantKey) => a.s === b.s && a.c === b.c;

/** Os grupos de tamanho e de cor da peça */
export function variantAxes(options: unknown): { size: OptionGroup | null; color: OptionGroup | null } {
  const groups = parseOptionGroups(options);
  const of = (axis: OptionAxis) => groups.find((g) => g.axis === axis) ?? null;
  return { size: of("size"), color: of("color") };
}

/** A variação escolhida (`picked` = ids das escolhas); null = a peça não tem tamanho nem cor, ou falta escolher */
export function variantKeyOf(options: unknown, picked: readonly string[]): VariantKey | null {
  const { size, color } = variantAxes(options);
  if (!size && !color) return null;
  const want = new Set(currentIds(parseOptionGroups(options), picked));
  const one = (g: OptionGroup | null) => {
    if (!g) return "";
    const hit = g.choices.filter((c) => want.has(c.id));
    return hit.length === 1 ? hit[0].id : null;
  };
  const [s, c] = [one(size), one(color)];
  return s === null || c === null ? null : { s, c };
}

/** A peça controla a quantidade por tamanho e cor? (tudo zerado também conta: é peça esgotada) */
export const hasVariants = (variants: readonly Variant[] | null | undefined): variants is readonly Variant[] => Boolean(variants?.length);
export const qtyOf = (variants: readonly Variant[], key: VariantKey): number => variants.find((v) => sameVariant(v, key))?.q ?? 0;
export const totalOf = (variants: readonly Variant[]): number => variants.reduce((n, v) => n + v.q, 0);

/** Ids dos tamanhos que têm unidade, na ordem da peça; com `color`, só naquela cor */
export function availableSizes(options: unknown, variants: readonly Variant[], color?: string | null): string[] {
  const { size } = variantAxes(options);
  return (size?.choices ?? []).filter((x) => !x.off && variants.some((v) => v.s === x.id && v.q > 0 && (!color || v.c === color))).map((x) => x.id);
}
/** Ids das cores que têm unidade; com `size`, só naquele tamanho */
export function availableColors(options: unknown, variants: readonly Variant[], size?: string | null): string[] {
  const { color } = variantAxes(options);
  return (color?.choices ?? []).filter((x) => !x.off && variants.some((v) => v.c === x.id && v.q > 0 && (!size || v.s === size))).map((x) => x.id);
}

/** Para "P 1 · M 2": só o que tem unidade, somando as cores. Peça só com cor mostra as cores */
export function sizeSummary(options: unknown, variants: readonly Variant[]): { name: string; qty: number }[] {
  const { size, color } = variantAxes(options);
  return ((size ?? color)?.choices ?? [])
    .map((x) => ({ name: x.name, qty: totalOf(variants.filter((v) => (size ? v.s : v.c) === x.id)) }))
    .filter((x) => x.qty > 0);
}

/** "M, Azul" */
export function variantText(options: unknown, key: VariantKey): string {
  const { size, color } = variantAxes(options);
  const name = (g: OptionGroup | null, id: string) => g?.choices.find((x) => x.id === id)?.name;
  return [name(size, key.s), name(color, key.c)].filter(Boolean).join(", ");
}

const cleanQty = (v: unknown): number => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) ? Math.min(MAX_VARIANT_QTY, Math.max(0, n)) : 0;
};

/**
 * A grade completa da peça a partir do que a tela mandou: toda combinação de tamanho e cor aparece uma vez, e a que
 * não veio fica com 0. Id que não existe na peça é ignorado; repetida, vale a última. Sem tamanho nem cor: lista vazia
 */
export function cleanVariants(raw: unknown, options: unknown): Variant[] {
  const { size, color } = variantAxes(options);
  if (!size && !color) return [];
  const sent = new Map<string, number>();
  for (const v of Array.isArray(raw) ? raw : []) if (v && typeof v === "object") sent.set(JSON.stringify([v.s ?? "", v.c ?? ""]), cleanQty(v.q));
  const ids = (g: OptionGroup | null) => (g ? g.choices.map((x) => x.id) : [""]);
  return ids(size).flatMap((s) => ids(color).map((c) => ({ s, c, q: sent.get(JSON.stringify([s, c])) ?? 0 })));
}

/* ------------------------------ quem usa ------------------------------ */

export type FashionStore = { categorySlug?: string | null; category?: { slug: string } | null; offersServices?: boolean | null };
/** Loja de moda ou calçados. Com "presta serviços" ligado, o catálogo dela é de serviços */
export const isFashion = (s: FashionStore): boolean => storeKindOf({ categorySlug: s.categorySlug ?? s.category?.slug, offersServices: s.offersServices }) === "fashion";

type Sellable = { options?: unknown; measure?: unknown; priceType?: string | null; course?: unknown; comboItems?: unknown; leadTimeDays?: number | null; build?: unknown };
/** Esta peça tem uma quantidade? O que não usa estoque, ou usa o de outros itens, não tem */
export const countsStock = (store: FashionStore, p: Sellable): boolean =>
  isFashion(store) && !soldByAmount({ measure: p.measure, options: p.options }) && cleanPriceType(p.priceType) !== "QUOTE" && p.course == null && !p.leadTimeDays && parseComboItems(p.comboItems).length === 0;
/** Pode ter quantidade por tamanho? No kit que o cliente monta o tamanho é de cada unidade: conta-se o kit inteiro */
export const canUseVariants = (store: FashionStore, p: Sellable): boolean =>
  countsStock(store, p) && !(parseBuild(p.build) && withAxes(p.options).some((g) => g.axis));

/* ------------------------------ tamanhos prontos ------------------------------ */

export type SizePreset = { id: string; name: string; sizes: { id: string; name: string; price: 0 }[] };
/** O id fica gravado na peça e na quantidade: nunca mude o prefixo */
const sizesOf = (prefix: string, names: readonly (string | number)[]) => names.map((n) => ({ id: `${prefix}_${String(n).toLowerCase()}`, name: String(n), price: 0 as const }));
const steps = (from: number, to: number, by: number) => Array.from({ length: (to - from) / by + 1 }, (_, i) => from + i * by);
export const presetSizes: readonly SizePreset[] = [
  { id: "letras", name: "PP P M G GG XG", sizes: sizesOf("tam", ["PP", "P", "M", "G", "GG", "XG"]) },
  { id: "numeros", name: "34 a 48", sizes: sizesOf("num", steps(34, 48, 2)) },
  { id: "calcado", name: "Calçado 33 a 44", sizes: sizesOf("cal", steps(33, 44, 1)) },
  { id: "infantil", name: "Infantil 2 a 16", sizes: sizesOf("inf", steps(2, 16, 2)) },
  { id: "unico", name: "Único", sizes: [{ id: "tam_unico", name: "Único", price: 0 }] },
];

/** O grupo de tamanhos ou de cores pronto para Product.options */
export const axisGroup = (axis: OptionAxis, choices: readonly { id: string; name: string; price?: number }[]): OptionGroup => ({
  id: axis === "size" ? "eixo_tam" : "eixo_cor",
  name: axis === "size" ? "Tamanho" : "Cor",
  min: 1,
  max: 1,
  axis,
  choices: choices.map((c) => ({ id: c.id, name: c.name, price: c.price ?? 0 })),
});

const AXIS_NAME: Record<OptionAxis, RegExp> = { size: /^(tamanhos?|numera[cç][aã]o|n[uú]mero)$/i, color: /^cor(es)?$/i };
/** Peça antiga: marca os grupos "Tamanho" e "Cor" de escolha única que ainda não têm o eixo (os ids ficam os mesmos) */
export const withAxes = (options: unknown): OptionGroup[] => {
  const groups = parseOptionGroups(options);
  return parseOptionGroups(
    groups.map((g) => {
      const axis = (["size", "color"] as const).find((a) => AXIS_NAME[a].test(g.name.trim()) && !groups.some((x) => x.axis === a));
      return !g.axis && !g.lib && g.min === 1 && g.max === 1 && axis ? { ...g, axis } : g;
    }),
  );
};
/** O tamanho ou a cor de uma peça, mesmo antiga: tem quantidade, não vira adicional da loja */
export const isAxisLike = (g: Omit<OptionGroup, "id">): boolean => Boolean(withAxes([{ ...g, id: "g" }])[0]?.axis);

/** "M (2)"; com uma só, o tamanho basta */
export const withQty = (name: string, q: number): string => (q > 1 ? `${name} (${q})` : name);
