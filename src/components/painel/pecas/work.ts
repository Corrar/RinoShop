import type { PieceInput } from "@/app/painel/produtos/pecas/input";
import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { sectionSingular } from "@/lib/piece-names/words";
import { typedMoneyError } from "@/lib/typed-money";
import { normalize } from "@/lib/utils";
import { oneEach, ONE_SIZE, qtyAt, sizeQty, totalQty, type Choice, type Grid } from "./grid";

/** As peças na tela: o que segue "Igual para todas", o que falta e o que vai para o servidor. Regras puras. */

export type Common = { section: string; price: string; sizes: Choice[] };
export type Piece = {
  key: string;
  /** null = a foto ainda não subiu */
  url: string | null;
  /** nome sugerido pela foto */
  ai?: string;
  /* só o que a pessoa mudou nesta peça; o resto segue "Igual para todas" */
  name?: string;
  price?: string;
  promo?: string;
  section?: string;
  own?: Grid;
};

export const blankCommon = (): Common => ({ section: "", price: "", sizes: [] });
export const newPiece = (): Piece => ({ key: newKey(), url: null });
/** crypto.randomUUID não existe em página sem https (loja testando pelo IP da rede) */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Campo apagado volta a seguir "Igual para todas" */
export function editPiece(p: Piece, patch: Partial<Omit<Piece, "key">>): Piece {
  const next = { ...p, ...patch };
  for (const f of ["name", "price", "promo", "section", "own"] as const) {
    const v = next[f];
    if (v === undefined || (typeof v === "string" && !v.trim())) delete next[f];
  }
  return next;
}

export const sectionOf = (p: Piece, c: Common): string => p.section ?? c.section;
export const nameOf = (p: Piece, c: Common): string => p.name ?? p.ai ?? sectionSingular(sectionOf(p, c));
export const priceOf = (p: Piece, c: Common): string => p.price ?? c.price;
export const gridOf = (p: Piece, c: Common): Grid => p.own ?? oneEach(c.sizes);

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export type Field = "photo" | "section" | "name" | "price" | "promo" | "sizes";
const noPrice = (p: Piece, c: Common) => Boolean(typedMoneyError(priceOf(p, c), MAX_MONEY_CENTS)) || !(parseMoney(priceOf(p, c)) > 0);
/** o que "Igual para todas" também responde */
const LACKS = {
  section: (p: Piece, c: Common) => !tidy(sectionOf(p, c)),
  price: noPrice,
  sizes: (p: Piece, c: Common) => totalQty(gridOf(p, c)) === 0,
};

/** O primeiro problema da peça, ou null. Sem seção ela entraria na loja com o nome "Peça" */
export function issueOf(p: Piece, c: Common): Field | null {
  if (!p.url) return "photo";
  if (LACKS.section(p, c)) return "section";
  if (noPrice(p, c)) return "price";
  if (tidy(nameOf(p, c)).length < 2) return "name";
  if (p.promo && (typedMoneyError(p.promo, MAX_MONEY_CENTS) || !(parseMoney(p.promo) > 0) || parseMoney(p.promo) >= parseMoney(priceOf(p, c)))) return "promo";
  return LACKS.sizes(p, c) ? "sizes" : null;
}

/** O que falta só em algumas peças: aí a linha diz em qual. Faltando em todas, basta o botão */
export function partly(list: readonly Piece[], c: Common): ReadonlySet<Field> {
  const fields = Object.keys(LACKS) as (keyof typeof LACKS)[];
  return new Set(fields.filter((f) => list.some((p) => LACKS[f](p, c)) && list.some((p) => !LACKS[f](p, c))));
}

/** Limite de envios ou sessão vencida barra todas de uma vez: o motivo, para dizer uma vez só */
export function blockedText(list: readonly Piece[], photos: Readonly<Record<string, { error?: string; blocked?: boolean } | undefined>>): string | null {
  const p = list.find((x) => !x.url && photos[x.key]?.blocked);
  return (p && photos[p.key]?.error) ?? null;
}

export type Bar = { ready: number; publish: string; missing: { text: string; field: Field; /** null = resolve em "Igual para todas" */ key: string | null } | null };
const many = (n: number, one: string, more: string) => (n === 1 ? one : more.replace("#", String(n)));

/** O que a barra de baixo diz. `sending` = fotos que ainda estão subindo (não são problema) */
export function barOf(list: readonly Piece[], c: Common, sending: ReadonlySet<string> = new Set()): Bar {
  const found = list.map((p) => ({ p, issue: issueOf(p, c) }));
  const ready = found.filter((x) => !x.issue).length;
  // foto subindo não esconde o preço que falta
  const real = found.map(({ p, issue }) => ({ p, issue: issue === "photo" && sending.has(p.key) ? issueOf({ ...p, url: "." }, c) : issue }));
  const of = (f: Field) => real.filter((x) => x.issue === f).map((x) => x.p);
  const field = (["section", "price", "sizes", "promo", "name", "photo"] as const).find((f) => of(f).length);
  if (!field) return { ready, publish: publishText(ready), missing: null };
  const those = of(field);
  const n = those.length;
  // ninguém mudou nesta parte: resolve de uma vez em "Igual para todas"
  const once = (field === "section" && !tidy(c.section) && those.length === list.length) || (field === "sizes" && those.every((p) => !p.own));
  const text = {
    section: once ? "Escolher a seção" : many(n, "Pôr 1 seção", "Pôr as seções (#)"),
    price: many(n, "Pôr 1 preço", "Pôr os preços (#)"),
    sizes: once ? "Escolher os tamanhos" : many(n, "Pôr 1 tamanho", "Pôr os tamanhos (#)"),
    promo: many(n, "Conferir 1 promoção", "Conferir as promoções (#)"),
    name: many(n, "Pôr 1 nome", "Pôr os nomes (#)"),
    photo: many(n, "Enviar 1 foto", "Enviar as que faltam (#)"),
  }[field];
  return { ready, publish: publishText(ready), missing: { text, field, key: once ? null : those[0].key } };
}
const publishText = (n: number) => `Publicar ${n === 1 ? "1 peça" : `${n} peças`}`;

/** A próxima peça que falta completar depois desta, dando a volta; null = só falta esta */
export function nextMissing(list: readonly Piece[], c: Common, key: string): string | null {
  const i = list.findIndex((p) => p.key === key);
  return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((p) => ![null, "photo"].includes(issueOf(p, c)))?.key ?? null;
}

/** Só o que tem unidade vai: tamanho com 0 não vira escolha para o cliente */
export function toInput(p: Piece, c: Common): PieceInput {
  const g = gridOf(p, c);
  const sizes = g.sizes.filter((s) => sizeQty(g, s.id) > 0);
  const colors = g.colors.filter((x) => sizes.some((s) => qtyAt(g, s.id, x.id) > 0));
  const one = sizes.length === 1 && sizes[0].id === ONE_SIZE;
  const base = { key: p.key, name: tidy(nameOf(p, c)).slice(0, 80), imageUrl: p.url ?? "", section: tidy(sectionOf(p, c)), price: parseMoney(priceOf(p, c)), promo: p.promo ? parseMoney(p.promo) : null };
  if (one && !colors.length) return { ...base, sizes: [], colors: [], variants: [], stock: totalQty(g) };
  const variants = sizes.flatMap((s) => (colors.length ? colors.map((x) => x.id) : [""]).map((x) => ({ s: one ? "" : s.id, c: x, q: qtyAt(g, s.id, x) }))).filter((v) => v.q > 0);
  return { ...base, sizes: one ? [] : sizes, colors, variants, stock: null };
}

const TABS: readonly [RegExp, string][] = [
  [/infanti|kids|bebe|menin[oa]/, "infantil"],
  [/calcado|tenis|sapat|sandalia|bota|chinelo|tamanco|scarpin/, "calcado"],
  [/bolsa|acessorio|mochila|carteira|cinto|bone|chapeu|oculos|brinco|colar|pulseira|joia/, "unico"],
  [/jeans|calca/, "numeros"],
];
/** A numeração que abre primeiro, pela seção (ou pelo ramo da loja) */
export const tabFor = (section: string, categorySlug = ""): string => TABS.find(([re]) => re.test(normalize(section)))?.[1] ?? (categorySlug === "calcados" && !section ? "calcado" : "letras");

const SECTIONS: Record<string, string[]> = {
  moda: ["Vestidos", "Blusas", "Calças", "Conjuntos", "Shorts", "Saias", "Calçados", "Acessórios"],
  calcados: ["Tênis", "Sandálias", "Sapatos", "Botas", "Chinelos", "Bolsas"],
};
/** As seções da loja e, depois, as mais comuns que ela ainda não tem */
export function sectionChoices(own: readonly string[], categorySlug: string): string[] {
  const have = new Set(own.map(normalize));
  return [...own, ...(SECTIONS[categorySlug] ?? SECTIONS.moda).filter((s) => !have.has(normalize(s)))];
}
