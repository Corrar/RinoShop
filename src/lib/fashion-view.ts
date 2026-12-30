import type { MenuProduct, MenuSection } from "@/components/site/store/types";
import { filterBySize, newestFirst, novelties, sizesInStock, sold } from "./fashion-list";
import { groupBySection } from "./menu-order";
import { sectionIds } from "./section-ids";
import { menuShelves } from "./store-menu";
import { normalize } from "./utils";
import { availableColors, hasVariants, variantAxes, withAxes, type Variant } from "./variants";

/* ==========================================================================
   A vitrine da loja de roupa (components/site/store/fashion): o que vai para
   o aparelho, as prateleiras do topo, a busca com tamanho e cor e as peças
   parecidas com a que foi vendida. Regras puras.
   ========================================================================== */

/** Peças vendidas que vão junto, para a sacola e o link direto. As mais antigas ficam de fora: a lista não cresce para sempre */
export const MAX_SOLD = 100;

/** As peças na ordem da vitrine (chegam na ordem da loja). A vendida vai para o fim, sem o que só serve para vender */
export function arrangePieces(products: readonly MenuProduct[]): MenuProduct[] {
  const list = newestFirst(products.map((p, i) => ({ p, section: p.section, sortOrder: i, createdAt: p.createdAt ?? 0 }))).map((x) => x.p);
  const gone = list.filter(sold).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return [...list.filter((p) => !sold(p)), ...gone.slice(0, MAX_SOLD).map((p) => ({ ...p, available: false, description: "", options: [], asks: [], questions: [] }))];
}

export type FashionMenu = {
  /** quantas peças estão à venda */
  count: number;
  news: MenuProduct[];
  highlights: MenuProduct[];
  highlightsLabel: string;
  top: MenuProduct[];
  sections: MenuSection[];
};

/** Seções só com o que está à venda, na ordem que veio, e o topo: o que está em Novidades não se repete nas outras prateleiras */
export function fashionMenu(products: readonly MenuProduct[], now: number): FashionMenu {
  const selling = products.filter((p) => !sold(p));
  const groups = groupBySection(selling.map((p, i) => ({ p, section: p.section, sortOrder: i })));
  const slugs = sectionIds(groups.map((g) => g.section), "sec-");
  const sections = groups.map((g, i) => ({ id: slugs[i], label: g.section, items: g.items.map((x) => x.p) }));
  const news = novelties(selling.map((p) => ({ p, available: p.available, stock: p.stock, createdAt: p.createdAt ?? 0 })), now).map((x) => x.p);
  return { count: selling.length, news, sections, ...menuShelves(selling, sections.map((s) => s.label), new Set(news)) };
}

/* ------------------------------ tamanho e cor ------------------------------ */

type Sized = { options: unknown; variants?: readonly Variant[] | null; available: boolean; stock: number | null };

/** "P · M · G": só os que têm unidade */
export function sizesText(p: Sized): string {
  const names = sizesInStock([p]);
  return names.length === 1 && normalize(names[0]).trim() === "unico" ? "Tamanho único" : names.join(" · ");
}

/** Nomes das cores que têm unidade. Peça antiga, sem quantidade por cor, vende todas as dela */
export function colorsOf(p: Sized): string[] {
  if (sold(p)) return [];
  if (!hasVariants(p.variants)) return (variantAxes(withAxes(p.options)).color?.choices ?? []).filter((c) => !c.off).map((c) => c.name);
  const has = new Set(availableColors(p.options, p.variants));
  return (variantAxes(p.options).color?.choices ?? []).filter((c) => has.has(c.id)).map((c) => c.name);
}

/** Para a busca do app: cores e tamanhos com unidade. Tamanho de uma letra fica de fora, porque ela não procura letra solta */
export const variantTerms = (p: Sized): string[] => [...new Set([...colorsOf(p), ...sizesInStock([p]).filter((n) => n.trim().length > 1)])];

/* ------------------------------ busca na loja ------------------------------ */

const words = (text: string) => normalize(text).split(" ").filter(Boolean);
/** "brancas", "branca" e "Branco" são a mesma cor */
const root = (w: string) => (w.length < 4 ? w : w.replace(/uis$/, "ul").replace(/s$/, "").replace(/[ao]$/, ""));
const SIZE_WORD = new Set(["tamanho", "tam", "numero", "numeracao"]);

/** As peças da busca e do filtro de tamanho. Um tamanho escrito ("vestido m") só acha a peça que tem aquele tamanho */
export function filterPieces(products: readonly MenuProduct[], query: string, size: string | null): MenuProduct[] {
  const list = filterBySize(products, size);
  const typed = words(query);
  if (!typed.length) return list;
  const known = new Set(products.flatMap((p) => variantAxes(withAxes(p.options)).size?.choices ?? []).map((c) => normalize(c.name).trim()));
  const sizes = typed.filter((t) => known.has(t));
  const rest = typed.filter((t) => !known.has(t) && !(sizes.length && SIZE_WORD.has(t)));
  return list.filter((p) => {
    const own = new Set([...sizesInStock([p]).map((n) => normalize(n).trim()), ...words(p.name)]);
    if (!sizes.every((t) => own.has(t))) return false;
    const hay = normalize(`${p.name} ${p.description} ${p.section}`);
    const colors = colorsOf(p).flatMap(words).map(root);
    return rest.every((t) => hay.includes(t) || colors.some((c) => c.startsWith(root(t))));
  });
}

/* ------------------------------ peça vendida ------------------------------ */

/** O link de uma peça: a que não está à venda (ou já saiu da lista) mostra que foi vendida */
export function pieceLink(products: readonly MenuProduct[], id: string): "sold" | "open" {
  const p = products.find((x) => x.id === id);
  return !p || sold(p) ? "sold" : "open";
}

/** Peças para quem chegou tarde: a mesma seção e o preço mais próximo primeiro. Sem saber qual era, as mais novas */
export function similarPieces(piece: MenuProduct | null, products: readonly MenuProduct[], max = 4): MenuProduct[] {
  const list = products.filter((p) => !sold(p) && p.id !== piece?.id);
  if (!piece) return list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, max);
  const other = (p: MenuProduct) => Number(p.section !== piece.section);
  const far = (p: MenuProduct) => Math.abs(p.price - piece.price);
  return list.sort((a, b) => other(a) - other(b) || far(a) - far(b)).slice(0, max);
}
