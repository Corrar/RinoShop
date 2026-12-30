import type { PieceInput } from "@/app/painel/produtos/pecas/input";
import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { isShoe, nameWithoutColor, sectionSingular } from "@/lib/piece-names/words";
import { typedMoneyError } from "@/lib/typed-money";
import { presetSizes } from "@/lib/variants";
import { normalize } from "@/lib/utils";
import { addColor, oneEach, ONE_SIZE, qtyAt, sizeQty, totalQty, type Choice, type Grid } from "./grid";
import { seenOf, shotsOf, type Seen, type Shot } from "./shots";

/** As peças na tela: o que segue "Igual para todas", o que falta e o que vai para o servidor. Regras puras. */

export type Common = { section: string; price: string; sizes: Choice[] };
export type Piece = {
  key: string;
  /** a foto principal; null = ainda não subiu */
  url: string | null;
  /** chave da foto principal, quando ela não é a que deu a chave à peça */
  shot?: string;
  /** o que o ajudante leu na principal e a cor que ela mostra (shots.ts) */
  ai?: Seen;
  c?: string;
  /** as outras fotos */
  more?: Shot[];
  /** cores que o ajudante juntou numa peça só */
  colors?: Choice[];
  /** a pessoa já decidiu as fotos: o ajudante não junta mais */
  mine?: true;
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
export function newKey(): string {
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

/** Da peça, de "Igual para todas", ou a que o ajudante escolheu */
export const sectionOf = (p: Piece, c: Common): string => p.section ?? (c.section.trim() ? c.section : (seenOf(p).section ?? c.section));
export function nameOf(p: Piece, c: Common): string {
  if (p.name !== undefined) return p.name;
  const name = seenOf(p).name;
  // uma peça em várias cores não leva o nome de uma delas
  return name ? (p.colors ? nameWithoutColor(name) : name) : sectionSingular(sectionOf(p, c));
}
const typed = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
/** A etiqueta é daquela peça: vale mais que o preço de todas */
export function priceOf(p: Piece, c: Common): string {
  const tag = seenOf(p).price;
  return p.price ?? (tag ? typed(tag) : c.price);
}
/** O preço que aparece veio da etiqueta na foto? */
export const fromTag = (p: Piece): boolean => p.price === undefined && Boolean(seenOf(p).price);
const ONE: Choice[] = [{ id: ONE_SIZE, name: presetSizes[presetSizes.length - 1].sizes[0].name }];
/** A peça é de calçado? null = não dá para saber. Vale a seção que a pessoa pôs nela, depois a leitura */
export function shoeOf(p: Piece): boolean | null {
  const { name, section } = seenOf(p);
  return isShoe(sectionSingular(p.section ?? "")) ?? isShoe(name) ?? isShoe(sectionSingular(section ?? ""));
}
const numbering = (s: Choice) => presetSizes.find((x) => x.sizes.some((y) => y.id === s.id))?.id;
/** Sandália não entra em P, M e G, nem blusa em 35 a 38: sem os tamanhos de todas, ela pede os dela */
function sizesFor(p: Piece, sizes: Choice[]): Choice[] {
  const shoe = shoeOf(p);
  const fits = (id?: string) => !id || id === "unico" || (id === "calcado") === shoe;
  return shoe === null ? sizes : sizes.filter((s) => fits(numbering(s)));
}
export const gridOf = (p: Piece, c: Common): Grid => p.own ?? (p.colors ?? []).reduce(addColor, oneEach(seenOf(p).oneSize ? ONE : sizesFor(p, c.sizes)));

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export type Field = "photo" | "section" | "name" | "price" | "promo" | "sizes";
const noPrice = (p: Piece, c: Common) => Boolean(typedMoneyError(priceOf(p, c), MAX_MONEY_CENTS)) || !(parseMoney(priceOf(p, c)) > 0);
/** o que "Igual para todas" também responde */
const LACKS = {
  section: (p: Piece, c: Common) => !tidy(sectionOf(p, c)),
  price: noPrice,
  sizes: (p: Piece, c: Common) => totalQty(gridOf(p, c)) === 0,
};

/** A peça como se as fotos já tivessem subido: foto no caminho não esconde o preço que falta */
export const asSent = (p: Piece): Piece => ({ ...p, url: p.url ?? ".", ...(p.more ? { more: p.more.map((s) => ({ ...s, url: s.url ?? "." })) } : {}) });

/** O primeiro problema da peça, ou null. Sem seção ela entraria na loja com o nome "Peça" */
export function issueOf(p: Piece, c: Common): Field | null {
  if (shotsOf(p).some((s) => !s.url)) return "photo";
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
  const s = list.flatMap(shotsOf).find((x) => !x.url && photos[x.key]?.blocked);
  return (s && photos[s.key]?.error) ?? null;
}

/** Cada peça já tem a sua seção: a de "Igual para todas" pode ficar vazia */
export const allPlaced = (list: readonly Piece[], c: Common): boolean => list.length > 0 && !tidy(c.section) && !list.some((p) => LACKS.section(p, c));

/**
 * O que a barra diz enquanto o ajudante lê: publicar agora poria a frente e as costas como duas peças. null = livre.
 * `late` = demorou (flow.ts); `ties` = o que ele leu e ainda vai juntar
 */
export const holdText = ({ reading, late, ties, rising }: { reading: boolean; late: boolean; ties: number; rising: number }): string | null =>
  (reading ? late : !ties) ? null : rising ? "Enviando fotos" : "Lendo as fotos";

export type Bar = { ready: number; publish: string; missing: { text: string; field: Field; /** null = resolve em "Igual para todas" */ key: string | null } | null };
const many = (n: number, one: string, more: string) => (n === 1 ? one : more.replace("#", String(n)));

/** O que a barra de baixo diz. `sending` = peças com foto ainda subindo (não são problema) */
export function barOf(list: readonly Piece[], c: Common, sending: ReadonlySet<string> = new Set()): Bar {
  const found = list.map((p) => ({ p, issue: issueOf(p, c) }));
  const ready = found.filter((x) => !x.issue).length;
  const real = found.map(({ p, issue }) => ({ p, issue: issue === "photo" && sending.has(p.key) ? issueOf(asSent(p), c) : issue }));
  const of = (f: Field) => real.filter((x) => x.issue === f).map((x) => x.p);
  const field = (["section", "price", "sizes", "promo", "name", "photo"] as const).find((f) => of(f).length);
  if (!field) return { ready, publish: publishText(ready), missing: null };
  const those = of(field);
  const n = those.length;
  // ninguém mudou nesta parte: resolve de uma vez em "Igual para todas"
  const once = (field === "section" && !tidy(c.section) && those.length === list.length) || (field === "sizes" && !c.sizes.length && those.every((p) => !p.own));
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
  // foto de uma cor que não vai para a loja fica sem a cor. A da cor da principal também: na loja, tocar nessa cor leva à principal
  const photos = (p.more ?? []).flatMap((s) => (s.url ? [{ url: s.url, ...(s.c && s.c !== p.c && colors.some((x) => x.id === s.c) ? { c: s.c } : {}) }] : []));
  const base = { key: p.key, name: tidy(nameOf(p, c)).slice(0, 80), imageUrl: p.url ?? "", photos, section: tidy(sectionOf(p, c)), price: parseMoney(priceOf(p, c)), promo: p.promo ? parseMoney(p.promo) : null };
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
