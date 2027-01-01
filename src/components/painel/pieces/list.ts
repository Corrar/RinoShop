import { priceOptions } from "@/lib/addons";
import { priceEdit } from "@/lib/catalog-list";
import { sold } from "@/lib/fashion-list";
import { priceText, promoOf, shownPrice } from "@/lib/price-type";
import { normalize } from "@/lib/utils";
import { canUseVariants, countsStock, hasVariants, totalOf, variantAxes, withAxes, withQty, type FashionStore, type Variant, type VariantKey } from "@/lib/variants";

/* ==========================================================================
   A lista "Peças" do painel: a linha, as abas, a busca, o toque em "Vendi" e
   qual aviso aparece. Regras puras, sem React.
   ========================================================================== */

type Named = { id: string; name: string };
/**
 * Como a peça conta: `grid` por tamanho e cor; `single` uma quantidade só; `ask` a loja ainda não disse quantas tem;
 * `none` não conta (encomenda, orçamento, combo)
 */
export type PieceKind = "grid" | "single" | "ask" | "none";
export type PieceRow = {
  id: string;
  name: string;
  section: string;
  tags: string;
  imageUrl: string | null;
  emoji: string;
  price: string;
  /** o preço é um número só e muda na própria lista; sem ele, o toque abre o cadastro */
  edit?: { cents: number; from: boolean } | null;
  /** preço antes da promoção */
  old: string | null;
  available: boolean;
  stock: number | null;
  kind: PieceKind;
  sizes: Named[];
  colors: Named[];
  v: Variant[];
};

export type PieceSource = {
  id: string; name: string; section: string; tags: string; imageUrl: string | null; available: boolean; stock: number | null;
  price: number; promoPrice: number | null; priceType: string; measure: unknown; course: unknown; comboItems: unknown; monthly?: unknown; leadTimeDays: number | null; options: unknown; build?: unknown;
};

export function pieceRow(p: PieceSource, variants: Variant[] | null | undefined, store: FashionStore, emoji: string): PieceRow {
  const price = shownPrice({ ...p, options: priceOptions(p.options) });
  const promo = promoOf(price);
  const options = withAxes(p.options);
  const counts = countsStock(store, { ...p, options });
  // no kit que o cliente monta, o tamanho é de cada unidade: aqui conta o kit
  const { size, color } = variantAxes(counts && !canUseVariants(store, { ...p, options }) ? [] : options);
  const named = (g: typeof size) => (g?.choices ?? []).map(({ id, name }) => ({ id, name }));
  const kind: PieceKind = !counts ? "none" : hasVariants(variants) ? "grid" : size || color || p.stock === null ? "ask" : "single";
  const how = priceEdit(p);
  return {
    id: p.id, name: p.name, section: p.section, tags: p.tags, imageUrl: p.imageUrl, emoji,
    price: priceText(price), edit: how && { cents: p.price, from: how === "FROM" }, old: promo?.was ?? null,
    available: p.available, stock: p.stock, kind, sizes: named(size), colors: named(color), v: variants ?? [],
  };
}

export const soldNow = (p: Pick<PieceRow, "available" | "stock">) => sold(p);
export const nameIn = (list: readonly Named[], id: string) => list.find((x) => x.id === id)?.name ?? "";
/** "M, Azul" */
export const keyText = (p: PieceRow, key: VariantKey) => [nameIn(p.sizes, key.s), nameIn(p.colors, key.c)].filter(Boolean).join(", ");

/** Quantas tem de cada tamanho (ou cor, na peça sem tamanho), só as que têm */
export function unitsOf(p: PieceRow): { name: string; n: number }[] {
  if (p.kind !== "grid") return [];
  const [list, of] = p.sizes.length ? [p.sizes, "s" as const] : [p.colors, "c" as const];
  return list.map((x) => ({ name: x.name, n: totalOf(p.v.filter((v) => v[of] === x.id)) })).filter((x) => x.n > 0);
}
/** "P · M (2)" */
export function unitsText(p: PieceRow): string {
  if (p.kind === "grid") return unitsOf(p).map((x) => withQty(x.name, x.n)).join(" · ");
  return p.kind !== "none" && p.stock ? `${p.stock} ${p.stock === 1 ? "unidade" : "unidades"}` : "";
}

/** O que o "Vendi" faz: baixa direto quando não há o que escolher */
export function tapOf(p: PieceRow): { go: "sell"; key: VariantKey | null } | { go: "choose" } | { go: "ask" } {
  if (p.kind === "single") return { go: "sell", key: null };
  if (p.kind !== "grid") return { go: "ask" };
  const left = p.v.filter((v) => v.q > 0);
  return left.length === 1 ? { go: "sell", key: { s: left[0].s, c: left[0].c } } : { go: "choose" };
}

/** A linha depois de vender, desfazer ou repor, com os números do servidor */
export function afterMove(p: PieceRow, now: { stock?: number | null; variants?: Variant[] }): PieceRow {
  const stock = now.stock === undefined ? p.stock : now.stock;
  const v = now.variants ?? p.v;
  const back = (p.stock ?? 1) <= 0 && (stock ?? 1) > 0;
  return { ...p, stock, v, kind: v.length ? "grid" : p.kind === "ask" && stock !== null ? "single" : p.kind, available: stock !== null && stock <= 0 ? false : back || p.available };
}

/** Vendeu a última: a linha sai de onde estava e as de baixo sobem */
export const leaves = (before: PieceRow, after: PieceRow): boolean => !soldNow(before) && soldNow(after);

/* ------------------------------ abas e busca ------------------------------ */

export type PieceTab = "venda" | "acabando" | "vendidas";
export const TABS: readonly { key: PieceTab; label: string }[] = [
  { key: "venda", label: "À venda" },
  { key: "acabando", label: "Acabando" },
  { key: "vendidas", label: "Vendidas" },
];
const inTab = (p: PieceRow, tab: PieceTab) => (tab === "vendidas" ? soldNow(p) : !soldNow(p) && (tab === "venda" || p.stock === 1));

/** À venda, com mais de um tamanho ou cor, e a loja ainda não disse quantas tem de cada: a mesma conta da revisão da loja */
export const uncounted = (list: readonly PieceRow[]): PieceRow[] => list.filter((p) => p.available && p.kind === "ask" && (p.sizes.length > 1 || p.colors.length > 1));

export const countTabs = (list: readonly PieceRow[]): Record<PieceTab, number> => ({
  venda: list.filter((p) => inTab(p, "venda")).length,
  acabando: list.filter((p) => inTab(p, "acabando")).length,
  vendidas: list.filter((p) => inTab(p, "vendidas")).length,
});

/** Os jeitos de dizer um tamanho, sem acento: "4 anos" e "4"; "39/40", "39" e "40" */
export function sizeNames(name: string): string[] {
  const full = normalize(name);
  const bare = full.replace(/ (anos?|mes(es)?)$/, "");
  const both = /^([a-z0-9]{1,4})\s*[/-]\s*([a-z0-9]{1,4})(?:\s+(?:anos?|mes(?:es)?))?$/i.exec(name.trim());
  return [...new Set([full, bare, ...(both ? [normalize(both[1]), normalize(both[2])] : [])])].filter(Boolean);
}
/** Os tamanhos que dá para vender hoje. Peça que não conta por tamanho mostra os que tem cadastrados */
const sizesNow = (p: PieceRow) => p.sizes.filter((s) => p.kind !== "grid" || p.v.some((v) => v.s === s.id && v.q > 0));
/** "4 anos" acha a peça de tamanho "4 anos" e a de tamanho "4", mas não a de "4 meses" */
const saysSize = (said: string, name: string) => sizeNames(name).includes(said) || normalize(name) === said.replace(/ anos?$/, "");

/** "vestido m": os vestidos que têm M. null = ninguém casa como tamanho, e vale a busca comum */
function withSize(list: readonly PieceRow[], words: readonly string[], has: (p: PieceRow, w: string) => boolean): PieceRow[] | null {
  const names = new Set(list.flatMap((p) => p.sizes.flatMap((s) => sizeNames(s.name))));
  const [said, rest]: [string[], string[]] = [[], []];
  for (let i = 0; i < words.length; ) {
    // o nome mais comprido primeiro: "4 anos" antes de "4"
    let n = Math.min(4, words.length - i);
    while (n > 0 && !names.has(words.slice(i, i + n).join(" "))) n--;
    if (n) said.push(words.slice(i, i + n).join(" "));
    else rest.push(words[i]);
    i += n || 1;
  }
  if (!said.length) return null;
  // uma letra só pode ser o começo de "macacão": mostra o que tem o tamanho sem esconder nenhum nome
  const fits = (p: PieceRow) => sizesNow(p).some((s) => said.some((x) => saysSize(x, s.name)));
  if (words.length === 1 && said[0].length === 1) return list.filter((p) => has(p, said[0]) || fits(p));
  // "vestido tamanho m", "conjunto 4 anos" na loja que escreve só "4"
  const kinds = rest.filter((w) => !/^(tamanho|tam|numero|n|anos?)$/.test(w));
  const bySize = list.filter((p) => kinds.every((w) => has(p, w)) && fits(p));
  if (!bySize.length) return null;
  // "Conjunto 2 peças" continua aparecendo em "conjunto 2"; "plus size" também é seção e etiqueta
  const inName = (p: PieceRow) => words.every((w) => normalize(p.name).split(" ").includes(w));
  const inText = (p: PieceRow) => said.every((x) => /[a-z]{4}/.test(x)) && words.every((w) => has(p, w));
  return list.filter((p) => inName(p) || inText(p) || bySize.includes(p));
}

/** Procurando, vale a loja inteira: a pessoa não sabe em que aba a peça está */
export function filterPieces(list: readonly PieceRow[], tab: PieceTab, q: string): PieceRow[] {
  const words = normalize(q).split(/\s+/).filter(Boolean);
  if (!words.length) return list.filter((p) => inTab(p, tab));
  const texts = new Map(list.map((p) => [p, normalize(`${p.name} ${p.section} ${p.tags} ${p.colors.map((c) => c.name).join(" ")}`)]));
  const has = (p: PieceRow, w: string) => texts.get(p)!.includes(w);
  const found = withSize(list, words, has) ?? list.filter((p) => words.every((w) => has(p, w)));
  // "saia": as saias antes do short que mora em "Saias e shorts"
  const inName = (p: PieceRow) => words.every((w) => normalize(p.name).includes(w));
  return [...found.filter(inName), ...found.filter((p) => !inName(p))];
}

/** Os filtros da lista comum, que outros lugares do painel ainda usam no endereço */
export const tabFrom = (filtro: unknown): PieceTab => (filtro === "repor" || filtro === "esgotados" || filtro === "vendidas" ? "vendidas" : filtro === "acabando" ? "acabando" : "venda");

/* ------------------------------ um aviso por vez ------------------------------ */

export type Notice = { key: "stuck" | "limit" | "check"; title: string; text: string; href: string | null };
export function oneNotice(o: { stuck: readonly Named[]; used: number; max: number | null; check: number; inApp?: boolean }): Notice | null {
  if (o.stuck.length)
    return {
      key: "stuck",
      title: o.stuck.length === 1 ? `Ninguém consegue pedir “${o.stuck[0].name}”` : `Ninguém consegue pedir ${o.stuck.length} peças`,
      text: "Acabou uma escolha obrigatória. Toque para acertar.",
      href: `/painel/produtos/${o.stuck[0].id}`,
    };
  if (o.max != null && o.used >= o.max)
    return { key: "limit", title: `Você chegou às ${o.max} peças do plano`, text: o.inApp ? "Exclua uma que não vende mais para cadastrar outra." : "Aumente o limite para cadastrar mais.", href: o.inApp ? null : "/painel/plano" };
  if (o.check) return { key: "check", title: o.check === 1 ? "1 peça pode ficar melhor" : `${o.check} peças podem ficar melhores`, text: "Veja como o cliente vê e como fica.", href: "/painel/produtos/conferir" };
  return null;
}
