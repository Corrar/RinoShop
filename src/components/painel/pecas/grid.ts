import { MAX_VARIANT_QTY, presetSizes, withQty } from "@/lib/variants";

/** Tamanhos, cores e quantidades de uma peça na tela "Novas peças". Regras puras. */

export type Choice = { id: string; name: string };
/** `q` = quantidade por "tamanho|cor" (cor vazia = a peça não tem cor) */
export type Grid = { sizes: Choice[]; colors: Choice[]; q: Record<string, number> };

/** peça de tamanho único: vira só estoque, sem escolha para o cliente */
export const ONE_SIZE = presetSizes[presetSizes.length - 1].sizes[0].id;

const at = (s: string, c: string) => `${s}|${c}`;
const presetOf = (id: string) => presetSizes.find((p) => p.sizes.some((s) => s.id === id));
const rank = new Map(presetSizes.flatMap((p) => p.sizes).map((s, i) => [s.id, i]));
const sorted = (sizes: Choice[]) => [...sizes].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
const plain = ({ id, name }: Choice): Choice => ({ id, name });

/** Liga ou desliga um tamanho. De outra numeração (38 numa peça P e M), troca: a peça tem uma numeração só */
export function toggleSize(sizes: readonly Choice[], size: Choice): Choice[] {
  if (sizes.some((s) => s.id === size.id)) return sizes.filter((s) => s.id !== size.id);
  const mine = presetOf(size.id);
  const fits = (s: Choice) => {
    const p = presetOf(s.id);
    return p ? p === mine : mine?.id !== "unico";
  };
  return sorted([...sizes.filter(fits), plain(size)]);
}

export const qtyAt = (g: Grid, sizeId: string, colorId: string): number => g.q[at(sizeId, colorId)] ?? 0;
const colorIds = (g: Grid) => (g.colors.length ? g.colors.map((c) => c.id) : [""]);
export const sizeQty = (g: Grid, sizeId: string): number => colorIds(g).reduce((n, c) => n + qtyAt(g, sizeId, c), 0);
export const totalQty = (g: Grid): number => g.sizes.reduce((n, s) => n + sizeQty(g, s.id), 0);

/** Muda uma quantidade; tamanho que a peça ainda não tinha entra */
export function setQty(g: Grid, size: Choice, colorId: string, qty: number): Grid {
  const n = Math.min(MAX_VARIANT_QTY, Math.max(0, Math.trunc(qty) || 0));
  return { ...g, sizes: g.sizes.some((s) => s.id === size.id) ? g.sizes : toggleSize(g.sizes, size), q: { ...g.q, [at(size.id, colorId)]: n } };
}

/** 1 unidade em cada tamanho */
export const oneEach = (sizes: readonly Choice[]): Grid => ({ sizes: sizes.map(plain), colors: [], q: Object.fromEntries(sizes.map((s) => [at(s.id, ""), 1])) });

/** Toque num tamanho dentro da peça: entra com 1 em cada cor, ou sai */
export function tapSize(g: Grid, size: Choice): Grid {
  const sizes = toggleSize(g.sizes, size);
  const next: Grid = { ...g, sizes, q: Object.fromEntries(Object.entries(g.q).filter(([k]) => sizes.some((s) => k.startsWith(`${s.id}|`)))) };
  return sizes.some((s) => s.id === size.id) ? colorIds(g).reduce((n, c) => setQty(n, size, c, 1), next) : next;
}

/** A primeira cor leva as quantidades que já estavam; as seguintes começam com 1 em cada tamanho */
export function addColor(g: Grid, color: Choice): Grid {
  if (g.colors.some((c) => c.id === color.id)) return g;
  const first = !g.colors.length;
  const q = { ...g.q };
  for (const s of g.sizes) {
    q[at(s.id, color.id)] = first ? qtyAt(g, s.id, "") : 1;
    if (first) delete q[at(s.id, "")];
  }
  return { ...g, colors: [...g.colors, plain(color)], q };
}

/** Tirando a última cor, as quantidades dela voltam a ser da peça */
export function dropColor(g: Grid, id: string): Grid {
  if (!g.colors.some((c) => c.id === id)) return g;
  const colors = g.colors.filter((c) => c.id !== id);
  const q = { ...g.q };
  for (const s of g.sizes) {
    if (!colors.length) q[at(s.id, "")] = qtyAt(g, s.id, id);
    delete q[at(s.id, id)];
  }
  return { ...g, colors, q };
}

/** "P · M (2) · 2 cores"; "" = nada para vender */
export function sizesText(g: Grid): string {
  const have = g.sizes.filter((s) => sizeQty(g, s.id) > 0).map((s) => {
    const n = sizeQty(g, s.id);
    return s.id === ONE_SIZE ? `${n} ${n === 1 ? "unidade" : "unidades"}` : withQty(s.name, n);
  });
  if (!have.length) return "";
  return [...have, ...(g.colors.length === 1 ? [g.colors[0].name] : g.colors.length ? [`${g.colors.length} cores`] : [])].join(" · ");
}
