import { normalize } from "./utils";

/*
 * Vitrine por foto do Início: junta os produtos com foto da cidade em prateleiras ("Para matar a
 * fome", "Para adoçar o dia"…) e em tipos ("Pastéis", "Docinhos"…). Só regra, sem banco nem tela.
 */

/** O mínimo que a vitrine precisa saber de um produto */
export type PhotoItem = {
  id: string;
  name: string;
  section: string;
  imageUrl: string | null;
  /** centavos: entre os tamanhos do mesmo produto, a vitrine mostra o mais em conta */
  price: number;
  orders: number;
  featured: boolean;
  store: { id: string; open: boolean; category: { slug: string } };
};

/* ------------------------------- tipos ------------------------------- */

export type ProductType = { slug: string; label: string; one: string; test: RegExp };

// ordem importa: o primeiro que casar é o tipo ("Mini pastel" é pastel, não porção)
export const PRODUCT_TYPES: readonly ProductType[] = [
  { slug: "pasteis", label: "Pastéis", one: "Pastel", test: /\bpaste(l|is|lao|loes)\b/ },
  { slug: "crepes", label: "Crepes", one: "Crepe", test: /\bcrepes?\b/ },
  { slug: "tapiocas", label: "Tapiocas", one: "Tapioca", test: /\btapiocas?\b/ },
  { slug: "pizzas", label: "Pizzas", one: "Pizza", test: /\bpizzas?\b/ },
  { slug: "lanches", label: "Lanches", one: "Lanche", test: /\blanches?\b|burger|hamburg|\bsmash\b|\bx.?tudo\b|\bcachorro.quente\b|\bhot.?dog\b|sanduiche/ },
  { slug: "esfihas", label: "Esfihas", one: "Esfiha", test: /esfi(h|rr)as?/ },
  { slug: "batatas", label: "Batatas", one: "Batata", test: /\bbatatas?\b/ },
  { slug: "acai", label: "Açaí", one: "Açaí", test: /\bacai\b/ },
  { slug: "sorvetes", label: "Sorvetes", one: "Sorvete", test: /sorvete|gelato|picole|milk.?shake/ },
  { slug: "bolos", label: "Bolos", one: "Bolo", test: /\bbolos?\b|\btortas?\b/ },
  { slug: "docinhos", label: "Docinhos", one: "Docinho", test: /brigadeiro|beijinho|docinhos?|conchinha|\bpao de mel\b|pirulito|brownie|trufa|bombom|cajuzinho/ },
  { slug: "sucos", label: "Sucos", one: "Suco", test: /\bsucos?\b|\bvitaminas? de\b|limonada/ },
  { slug: "salgados", label: "Salgados", one: "Salgado", test: /salgad(o|inho)s?|coxinha|\bpao de queijo\b|empad|quibe|kibe/ },
  { slug: "marmitas", label: "Marmitas", one: "Marmita", test: /marmit|\bprato feito\b|\balmoco\b/ },
  { slug: "espetinhos", label: "Espetinhos", one: "Espetinho", test: /espetinho|churrasco/ },
  { slug: "perfumaria", label: "Perfumaria", one: "Perfume", test: /perfume|splash|colonia|desodorante/ },
  { slug: "maquiagem", label: "Maquiagem", one: "Maquiagem", test: /maquiagem|paleta|sombras?\b|batom|gloss|rimel|\bbruma\b|blush|corretivo/ },
  { slug: "pele", label: "Pele", one: "Creme", test: /hidratante|\bserum\b|protetor solar|esfoliante|sabonete/ },
  { slug: "cabelo", label: "Cabelo", one: "Cabelo", test: /x?shampoo|xampu|xampoo|condicionador|mascara capilar/ },
  { slug: "vestidos", label: "Vestidos", one: "Vestido", test: /\bvestidos?\b/ },
  { slug: "camisetas", label: "Camisetas", one: "Camiseta", test: /camisetas?|\bblusas?\b|\bcamisas?\b/ },
  { slug: "calcados", label: "Calçados", one: "Calçado", test: /\btenis\b|sandalia|chinelo|\bbotas?\b|sapat/ },
  { slug: "oculos", label: "Óculos", one: "Óculos", test: /\boculos\b/ },
];

const BY_TYPE = new Map(PRODUCT_TYPES.map((t) => [t.slug, t]));

/** seções em que o nome do produto costuma ser só o sabor: "Pizza" em "Pastéis" é um pastel de pizza */
const FLAVORED = new Set(["pasteis", "crepes", "tapiocas", "pizzas", "esfihas"]);
const DRINK = /\bagua\b|refrigerante|refri\b|cerveja|\bsucos?\b|\btonica\b|\blata\b|\d ?(ml|litros?)\b|bebida/;

/** Tipo pelo nome; sem pista no nome (ou quando ele é só o sabor), pela seção do cardápio */
export function typeOf(p: { name: string; section: string }): ProductType | null {
  const name = normalize(p.name);
  const section = normalize(p.section);
  const byName = PRODUCT_TYPES.find((t) => t.test.test(name));
  const bySection = PRODUCT_TYPES.find((t) => t.test.test(section));
  if (byName) {
    const flavor = bySection && FLAVORED.has(bySection.slug) && !bySection.test.test(name) && !byName.test.test(section) && !DRINK.test(name);
    return flavor ? bySection : byName;
  }
  // "Refrigerante" em "Pizzas e bebidas" não é uma pizza
  return DRINK.test(name) ? null : (bySection ?? null);
}

/** "Carne" sozinho não diz o que é: vira "Pastel · Carne". O nome que já diz fica como a loja escreveu. */
export function photoLabel(p: { name: string; section: string }): string {
  const t = typeOf(p);
  return !t || t.test.test(normalize(p.name)) ? p.name.trim() : `${t.one} · ${p.name.trim()}`;
}

/* ---------------------------- quantidade no nome ---------------------------- */

const UNIT = /\s*(?:[-–—]\s*|\()((?:meio |um )?cento|unidade|cada|duzia|dúzia|meia d[uú]zia|m[eé]di[oa]|grande|pequen[oa]|fam[ií]lia)\)?\s*$/i;

/** "Beijinho - meio cento" → nome "Beijinho", quantidade "meio cento" (vai ao lado do preço) */
export function splitUnit(name: string): { title: string; unit: string | null } {
  const m = name.match(UNIT);
  if (!m || !m.index) return { title: name.trim(), unit: null };
  const unit = m[1].toLowerCase();
  return { title: name.slice(0, m.index).trim(), unit: unit === "unidade" ? "cada" : unit };
}

/** Chave do mesmo produto em outro tamanho: "Batata frita grande" e "Batata frita (média)" são um só */
export function sameThing(p: { name: string; store: { id: string } }): string {
  const base = normalize(splitUnit(p.name).title)
    .replace(/\b(grande|media|medio|pequena|pequeno|familia|\d+ (unidades|ml|litros?))\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${p.store.id}:${base}`;
}

/* ------------------------------ prateleiras ------------------------------ */

export type ShelfKey = "fome" | "doce" | "cuidar" | "vestir" | "casa" | "pet";
/** título em cinza com a palavra-chave em preto: "Para matar a **fome**" */
export type ShelfTitle = { before: string; word: string; after?: string };

export const SHELVES: Record<ShelfKey, ShelfTitle> = {
  fome: { before: "Para matar a", word: "fome" },
  doce: { before: "Para", word: "adoçar", after: "o dia" },
  cuidar: { before: "Para se", word: "cuidar" },
  vestir: { before: "Para", word: "vestir", after: "e usar" },
  casa: { before: "Para a sua", word: "casa" },
  pet: { before: "Para o seu", word: "pet" },
};
export const SHELF_KEYS = Object.keys(SHELVES) as ShelfKey[];
export const shelfText = (t: ShelfTitle) => [t.before, t.word, t.after].filter(Boolean).join(" ");

const TYPE_SHELF: Record<string, ShelfKey> = {
  pasteis: "fome", crepes: "fome", tapiocas: "fome", pizzas: "fome", lanches: "fome", esfihas: "fome", batatas: "fome",
  salgados: "fome", marmitas: "fome", espetinhos: "fome",
  acai: "doce", sorvetes: "doce", bolos: "doce", docinhos: "doce",
  perfumaria: "cuidar", maquiagem: "cuidar", pele: "cuidar", cabelo: "cuidar",
  vestidos: "vestir", camisetas: "vestir", calcados: "vestir", oculos: "vestir",
};
const CATEGORY_SHELF: Record<string, ShelfKey> = {
  restaurantes: "fome", lanches: "fome", pizzarias: "fome", padarias: "fome",
  "acai-e-doces": "doce",
  beleza: "cuidar", farmacias: "cuidar", saude: "cuidar",
  moda: "vestir", calcados: "vestir",
  "casa-e-construcao": "casa", mercados: "casa", eletronicos: "casa",
  pet: "pet",
};
const SWEET = /\bdoces?\b|chocolate|nutella|avela|prestigio|goiabada|romeu|\bchurros\b/;
const WEAR = /necessaire|\bbolsas?\b|\boculos\b|\bbrincos?\b|\bcolar\b|pulseira|\bbone\b/;

/** Em que prateleira o produto entra (null = em nenhuma: bebida avulsa, adicional, serviço…) */
export function shelfOf(p: PhotoItem): ShelfKey | null {
  const name = normalize(p.name);
  const section = normalize(p.section);
  if (/\badiciona(l|is)\b|\bextras?\b|\bacrescimo/.test(`${name} ${section}`)) return null;
  const type = typeOf(p);
  const shelf = type && TYPE_SHELF[type.slug];
  if (!shelf && (DRINK.test(name) || DRINK.test(section))) return null;
  // crepe de chocolate, pastel de banana, tapioca doce
  if (shelf === "fome" && (SWEET.test(name) || SWEET.test(section))) return "doce";
  if (WEAR.test(name)) return "vestir";
  return shelf ?? CATEGORY_SHELF[p.store.category.slug] ?? null;
}

/* -------------------------------- escolha -------------------------------- */

/** Intercala os grupos mantendo a ordem de cada um: A1 B1 C1 A2 B2… */
export function spread<T>(list: readonly T[], key: (t: T) => string): T[] {
  const groups = new Map<string, T[]>();
  for (const t of list) {
    const k = key(t);
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  const out: T[] = [];
  const all = [...groups.values()];
  for (let i = 0; out.length < list.length; i++) for (const g of all) if (i < g.length) out.push(g[i]);
  return out;
}

/** O nome já diz o que é (sem precisar da seção)? Esses vêm antes. */
const clear = (p: PhotoItem) => {
  const t = typeOf(p);
  return !t || t.test.test(normalize(p.name));
};

/**
 * Ordem da vitrine: loja aberta, mais pedido, nome claro, destaque da loja, ordem do cardápio.
 * Tamanhos do mesmo produto viram um só; lojas e tipos se revezam, para uma loja grande não tomar tudo.
 */
export function rankPhotos<T extends PhotoItem>(list: readonly T[]): T[] {
  const n = (b: boolean) => Number(b);
  const sorted = list
    .map((p, i) => ({ p, i }))
    .sort(
      (a, b) =>
        n(b.p.store.open) - n(a.p.store.open) ||
        b.p.orders - a.p.orders ||
        n(clear(b.p)) - n(clear(a.p)) ||
        n(b.p.featured) - n(a.p.featured) ||
        a.i - b.i,
    )
    .map((x) => x.p);
  const best = new Map<string, T>();
  for (const p of sorted) {
    const k = sameThing(p);
    const b = best.get(k);
    // guarda o lugar do primeiro; com os mesmos pedidos, fica o tamanho mais em conta
    if (!b || (p.orders === b.orders && p.price > 0 && p.price < b.price)) best.set(k, p);
  }
  const unique = [...best.values()];
  // abertas primeiro também depois de intercalar
  const mix = (l: T[]) => spread(spread(l, (p) => `${p.store.id}:${typeOf(p)?.slug ?? p.id}`), (p) => p.store.id);
  return [...mix(unique.filter((p) => p.store.open)), ...mix(unique.filter((p) => !p.store.open))];
}

export type ShelfLayout = "rail" | "mosaic" | "list";
const LAYOUTS: ShelfLayout[] = ["rail", "mosaic", "list"];
/** abaixo disso a prateleira parece vazia: não aparece */
export const SHELF_MIN = 3;
const HERO_MAX = 4;
const TYPES_MIN = 3;

export type HomeShelves<T> = {
  /** fotos grandes do topo: uma por loja */
  hero: T[];
  /** "Escolha pela foto": um produto de exemplo por tipo */
  types: { slug: string; label: string; item: T }[];
  shelves: { key: ShelfKey; title: ShelfTitle; layout: ShelfLayout; items: T[]; more: boolean }[];
  /** fotos de cada loja para a capa do cartão (até 3, sem repetir o topo quando dá) */
  byStore: Map<string, T[]>;
};

const foodOrSweet = new Set<ShelfKey | null>(["fome", "doce"]);

/** Monta o Início a partir de todos os produtos com foto da cidade */
export function buildHomeShelves<T extends PhotoItem>(all: readonly T[], { perShelf = 10 } = {}): HomeShelves<T> {
  const ranked = rankPhotos(all.filter((p) => p.imageUrl));
  const shelf = new Map(ranked.map((p) => [p.id, shelfOf(p)]));

  // topo: uma foto por loja; comida e doce puxam mais o olho, então vêm antes (dentro de aberta/fechada)
  const hero: T[] = [];
  const heroStores = new Set<string>();
  const inHeroOrder = [...ranked].sort(
    (a, b) => Number(b.store.open) - Number(a.store.open) || Number(foodOrSweet.has(shelf.get(b.id)!)) - Number(foodOrSweet.has(shelf.get(a.id)!)),
  );
  for (const p of inHeroOrder) {
    if (hero.length >= HERO_MAX) break;
    if (!shelf.get(p.id) || heroStores.has(p.store.id)) continue;
    heroStores.add(p.store.id);
    hero.push(p);
  }
  const used = new Set(hero.map((p) => p.imageUrl));

  const lists = new Map<ShelfKey, T[]>();
  for (const p of ranked) {
    const k = shelf.get(p.id);
    if (!k) continue;
    if (!lists.has(k)) lists.set(k, []);
    lists.get(k)!.push(p);
  }
  // quem tem loja aberta sobe; no mais, a ordem fixa
  const keys = SHELF_KEYS.filter((k) => (lists.get(k)?.length ?? 0) >= SHELF_MIN).sort(
    (a, b) => Number(lists.get(b)![0].store.open) - Number(lists.get(a)![0].store.open),
  );
  const shelves = keys.map((key, i) => {
    const list = lists.get(key)!;
    const fresh = list.filter((p) => !used.has(p.imageUrl));
    const pick = fresh.length >= SHELF_MIN ? fresh : list;
    const layout = LAYOUTS[i % LAYOUTS.length];
    const items = pick.slice(0, layout === "rail" ? perShelf : layout === "mosaic" ? 5 : 6);
    return { key, title: SHELVES[key], layout, items, more: all.filter((p) => p.imageUrl && shelfOf(p) === key).length > items.length };
  });
  const shown = new Set(shelves.flatMap((s) => s.items.map((p) => p.imageUrl)));

  // tipos: de preferência uma foto que ainda não apareceu na página
  const typeItems = new Map<string, T[]>();
  for (const p of ranked) {
    const t = typeOf(p);
    if (!t) continue;
    if (!typeItems.has(t.slug)) typeItems.set(t.slug, []);
    typeItems.get(t.slug)!.push(p);
  }
  const list = [...typeItems].map(([slug, list]) => ({
    slug,
    label: BY_TYPE.get(slug)!.label,
    item: list.find((p) => !used.has(p.imageUrl) && !shown.has(p.imageUrl)) ?? list.find((p) => !used.has(p.imageUrl)) ?? list[0],
  }));
  // comida e bebida primeiro; dentro de cada parte, as lojas se revezam
  const edible = (slug: string) => slug === "sucos" || foodOrSweet.has(TYPE_SHELF[slug] ?? null);
  const types = [true, false].flatMap((e) =>
    spread(
      list.filter((t) => edible(t.slug) === e),
      (t) => t.item.store.id,
    ),
  );

  const byStore = new Map<string, T[]>();
  for (const id of new Set(ranked.map((p) => p.store.id))) {
    const own = ranked.filter((p) => p.store.id === id);
    // garrafa de água e refrigerante não são a cara da loja: só entram se faltar foto
    const drink = (p: T) => !typeOf(p) && DRINK.test(normalize(p.name));
    const seen = new Set<string | null>();
    const order = [...own.filter((p) => !shown.has(p.imageUrl) && !used.has(p.imageUrl)), ...own.filter((p) => shown.has(p.imageUrl) && !used.has(p.imageUrl)), ...own.filter((p) => used.has(p.imageUrl))];
    byStore.set(id, [...order.filter((p) => !drink(p)), ...order.filter(drink)].filter((p) => !seen.has(p.imageUrl) && seen.add(p.imageUrl)).slice(0, 3));
  }

  return { hero, types: types.length >= TYPES_MIN ? types : [], shelves, byStore };
}

/** Página "Ver mais": tudo de uma prateleira ou de um tipo, na ordem da vitrine */
export function vitrineOf<T extends PhotoItem>(all: readonly T[], slug: string): { title: ShelfTitle; items: T[] } | null {
  const key = SHELF_KEYS.find((k) => k === slug);
  const type = BY_TYPE.get(slug);
  if (!key && !type) return null;
  const items = rankPhotos(all.filter((p) => p.imageUrl && (key ? shelfOf(p) === key : typeOf(p)?.slug === slug)));
  return { title: key ? SHELVES[key] : { before: "", word: type!.label }, items };
}
