import { openNow } from "./hours";
import { priceUnit, type PriceExtra } from "./list-price";
import { normalize } from "./utils";

/*
 * Vitrine por foto do Início: junta os produtos com foto da cidade em prateleiras ("Para matar a
 * fome", "Para adoçar o dia"…) e em tipos ("Pastéis", "Docinhos"…). Só regra, sem banco nem tela.
 */

/** O mínimo que a vitrine precisa saber de um produto */
export type PhotoItem = PriceExtra & {
  id: string;
  name: string;
  section: string;
  imageUrl: string | null;
  /** centavos: entre os tamanhos do mesmo produto, a vitrine mostra o mais em conta */
  price: number;
  orders: number;
  featured: boolean;
  /** quando o produto é vendido, se agora está fora do horário dele ("segunda a sexta, das 11:00 às 14:00") */
  off?: string | null;
  /** a foto é uma arte com texto por cima: nas fotos grandes, vem depois das limpas */
  flyer?: boolean;
  store: { id: string; open: boolean; paused?: boolean; category: { slug: string } };
};

/* ------------------------------- tipos ------------------------------- */

export type ProductType = { slug: string; label: string; one: string; test: RegExp };

// vale a palavra que vem antes no nome ("Marmita com suco" é marmita); no empate, a ordem daqui
export const PRODUCT_TYPES: readonly ProductType[] = [
  { slug: "pasteis", label: "Pastéis", one: "Pastel", test: /\bpaste(l|is|lao|loes)\b/ },
  { slug: "crepes", label: "Crepes", one: "Crepe", test: /\bcrepes?\b/ },
  { slug: "tapiocas", label: "Tapiocas", one: "Tapioca", test: /\btapiocas?\b/ },
  { slug: "pizzas", label: "Pizzas", one: "Pizza", test: /\bpizzas?\b/ },
  { slug: "lanches", label: "Lanches", one: "Lanche", test: /\blanches?\b|burger|hamburg|\bsmash\b|\bx.?tudo\b|\bcachorro.quente\b|\bhot.?dog\b|sanduiche/ },
  { slug: "esfihas", label: "Esfihas", one: "Esfiha", test: /esfi(h|rr)as?/ },
  { slug: "batatas", label: "Batatas", one: "Batata", test: /\bbatatas?\b/ },
  { slug: "acai", label: "Açaí", one: "Açaí", test: /\bacai\b/ },
  { slug: "sorvetes", label: "Sorvetes", one: "Sorvete", test: /sorvete|gelato|picole|milk.?shake|\bpaletas? mexicanas?\b/ },
  { slug: "bolos", label: "Bolos", one: "Bolo", test: /\bbolos?\b|\btortas?\b/ },
  { slug: "docinhos", label: "Docinhos", one: "Docinho", test: /brigadeiro|beijinho|docinhos?|conchinha|\bpao de mel\b|pirulito|brownie|trufa|bombom|cajuzinho/ },
  { slug: "sucos", label: "Sucos", one: "Suco", test: /\bsucos?\b|\bvitaminas? de\b|limonada/ },
  { slug: "salgados", label: "Salgados", one: "Salgado", test: /salgad(o|inho)s?|coxinha|\bpao de queijo\b|empad|quibe|kibe/ },
  { slug: "marmitas", label: "Marmitas", one: "Marmita", test: /marmit|\bprato feito\b|\balmoco\b/ },
  { slug: "espetinhos", label: "Espetinhos", one: "Espetinho", test: /espetinho|churrasco/ },
  { slug: "perfumaria", label: "Perfumaria", one: "Perfume", test: /perfume|splash|colonia|desodorante/ },
  { slug: "maquiagem", label: "Maquiagem", one: "Maquiagem", test: /maquiagem|paleta|sombras?\b|batom|gloss|rimel|\bbruma\b|blush|\bcorretivo (facial|de olheiras?)\b/ },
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
const CARE = new Set(["perfumaria", "maquiagem", "pele", "cabelo"]);
const WORN = new Set(["vestidos", "camisetas", "calcados", "oculos"]);

/*
 * O ramo da loja decide o que uma palavra quer dizer: "crepe" é tecido na loja de roupa, "paleta" é
 * carne no açougue. "Outros" (e ramo novo) aceita tudo.
 */
const FOOD_STORES = new Set(["restaurantes", "lanches", "pizzarias", "padarias", "acai-e-doces", "mercados"]);
const CARE_STORES = new Set(["beleza", "farmacias", "saude", "moda", "calcados", "presentes"]);
const WEAR_STORES = new Set(["moda", "calcados", "beleza", "presentes"]);
const OTHER_STORES = new Set(["pet", "agro", "automotivo", "casa-e-construcao", "eletronicos", "servicos"]);
type Family = "food" | "care" | "worn";
type Named = { name: string; section: string; store?: { category: { slug: string } } };

function sells(p: Named, family: Family): boolean {
  const cat = p.store?.category.slug;
  if (!cat) return true;
  if (![FOOD_STORES, CARE_STORES, WEAR_STORES, OTHER_STORES].some((s) => s.has(cat))) return true;
  return (family === "food" ? FOOD_STORES : family === "care" ? CARE_STORES : WEAR_STORES).has(cat);
}
/** a cara da loja: beleza abre com cosmético mesmo vendendo óculos também */
const MAIN: Record<string, Family> = { beleza: "care", farmacias: "care", saude: "care", moda: "worn", calcados: "worn" };
const familyOf = (slug: string): Family => (CARE.has(slug) ? "care" : WORN.has(slug) ? "worn" : "food");

/** objeto que leva nome de comida: "Blusa tom pastel", "Fita crepe", "Topo de bolo" */
const OBJECT = /^(mini |kit )?(vestidos?|blusas?|saias?|calcas?|camisas?|camisetas?|conjuntos?|shorts?|macac(ao|oes)|macaquinhos?|cropped|tecidos?|fitas?|giz|lapis|canetas?|cadernos?|tintas?|chaveiros?|brincos?|pelucias?|canecas?|almofadas?)\b|\b(topo|forma|vela|caixa|suporte)s? (de|para|p) (bolos?|tortas?|pizzas?|docinhos?)\b|\bcrepe \d+ ?mm\b/;
/** cortes de carne com nome de outra coisa */
const MEAT = /\bpaletas? (suina|bovina|de (porco|boi|cordeiro|carneiro|leitao))\b|\bt.?bone\b/g;
const FOR_PET = /\bpara (caes|cao|cachorros?|gatos?|pets?)\b|\bracao\b/;

const DRINK_WORD = "agua(?! (micelar|de colonia|termal|sanitaria|oxigenada|perfumada))|refrigerantes?|refri|cervejas?|sucos?|coca|guarana|fanta|sprite|pepsi|energeticos?|h2oh|kuat|tonica|skol|brahma|heineken|chopp?|vinhos?|bebidas?";
const DRINK = new RegExp(`\\b(${DRINK_WORD})\\b`);
/** só dizem bebida no começo do nome: "Bolo de café" e "Trufa de caipirinha" são doce */
const DRINK_START = "cafes?(?! (da|de) (manha|tarde)| colonial|.*(\\d ?k?g\\b|\\bmoido|\\bem (po|graos)\\b|\\bsoluvel))|cafezinho|cappuccino|capuccino|expresso|cha(?! (de (dentro|fora|bebe|panela|cozinha|lingerie)|da tarde|bar|revelacao|.*\\d ?k?g\\b))|limonadas?|sodas?(?! caustica)|caipi(rinhas?|roskas?|vodkas?|frutas?)|vitaminas? de|detox(?! (capilar|facial|corporal))|long neck";
const DRINK_FIRST = new RegExp(`^(${DRINK_WORD}|${DRINK_START})\\b`);
/** seção que só tem bebida: "Sucos detox", mas não "Vinhos e queijos" */
const DRINK_SECTION = /^(bebidas?|sucos?|refrigerantes?|cervejas?|chopps?|drinks?|aguas?|vinhos?|chas|coqueteis|caipirinhas?|limonadas?|energeticos?|detox)\b(?!.*\bcombos?\b)(?!.* e (?!bebida|suco|refri|cerveja|chopp|drink|agua|vinho|chas?\b|cafes?\b|caipi|limonada|soda|energetico|vitamina|quente|gelad|natura))/;
const VOLUME = /\blata\b|\d ?(ml|l|litros?)\b/;

/** Bebida avulsa? "X-bacon + refri" é lanche, "Copo 300ml" de açaí é açaí e "Creme 300ml" é creme */
export const isDrink = (p: Named): boolean => drinkName(p) || (sells(p, "food") && !p.name.includes("+") && !/\bcombo\b/.test(normalize(p.name)) && DRINK_SECTION.test(normalize(p.section)));

/** o nome já diz que é bebida */
function drinkName(p: Named): boolean {
  if (!sells(p, "food")) return false;
  const name = normalize(p.name);
  if (DRINK_FIRST.test(name)) return true;
  if (p.name.includes("+") || /\bcombo\b|\bcom\b|\be\b/.test(name)) return false;
  return DRINK.test(name) || /\blong neck\b/.test(name) || (VOLUME.test(name) && /bebida|cerveja|refri/.test(normalize(p.section)));
}

/** Tipo pelo nome; sem pista no nome (ou quando ele é só o sabor), pela seção do cardápio */
export function typeOf(p: Named): ProductType | null {
  const name = normalize(p.name).replace(MEAT, " ");
  const section = normalize(p.section);
  if (FOR_PET.test(name)) return null;
  const object = OBJECT.test(name);
  const allowed = PRODUCT_TYPES.filter((t) => {
    const f = familyOf(t.slug);
    return sells(p, f) && !(f === "food" && object);
  });
  let byName: ProductType | null = null;
  let at = Infinity;
  for (const t of allowed) {
    const i = name.search(t.test);
    if (i >= 0 && i < at) [byName, at] = [t, i];
  }
  const bySection = allowed.find((t) => t.test.test(section)) ?? null;
  if (byName) {
    const flavor = bySection && FLAVORED.has(bySection.slug) && !bySection.test.test(name) && !byName.test.test(section) && !drinkName(p);
    return flavor ? bySection : byName;
  }
  // "Refrigerante" em "Pizzas e bebidas" não é uma pizza
  return drinkName(p) ? null : bySection;
}

/** "Carne" sozinho não diz o que é: vira "Pastel · Carne". O nome que já diz fica como a loja escreveu. */
export function photoLabel(p: Named): string {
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

/** Nome e quantidade do cartão. O preço por kg ou por quantidade do cadastro vale mais que o que está escrito no nome. */
export function photoName(p: Named & PriceExtra): { title: string; unit: string | null } {
  const label = photoLabel(p);
  const named = splitUnit(label);
  const own = priceUnit(p);
  if (!own) return named;
  return { title: named.unit && own.endsWith(named.unit) ? named.title : label, unit: own };
}

/** Chave do mesmo produto em outro tamanho: "Batata frita grande" e "Batata frita (média)" são um só; pizza e esfiha de calabresa, não */
export function sameThing(p: Named & { store: { id: string } }): string {
  const base = normalize(splitUnit(p.name).title)
    .replace(/\b(grande|media|medio|pequena|pequeno|familia|\d+ (unidades|ml|litros?))\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${p.store.id}:${typeOf(p)?.slug ?? normalize(p.section)}:${base}`;
}

/** Nome igualzinho, na mesma seção, com outra foto: são peças diferentes ("Vestido longo" quatro vezes) */
const twoPieces = (a: PhotoItem, b: PhotoItem) =>
  normalize(a.name) === normalize(b.name) && normalize(a.section) === normalize(b.section) && a.imageUrl !== b.imageUrl;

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
/** No Início o título é curto e o de doce acompanha a hora (`minutes`: minutos desde a meia-noite, no relógio da cidade) */
export function homeTitle(key: ShelfKey, minutes: number): string {
  if (key === "doce") return minutes >= 18 * 60 || minutes < 5 * 60 ? "Para adoçar a noite" : minutes >= 12 * 60 ? "Doce da tarde" : "Para adoçar o dia";
  return { fome: "Bateu a fome", cuidar: "Hora de se cuidar", vestir: "Para vestir", casa: "Para a casa", pet: "Para o pet" }[key];
}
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
const NOT_SWEET = /\b(batatas?|milho) doces?\b/g;
const WEAR = /necessaire|\bbolsas?\b|\boculos\b|\bbrincos?\b|\bcolar\b|pulseira|\bbone\b/;

/** Em que prateleira o produto entra (null = em nenhuma: bebida avulsa, adicional, serviço…) */
export function shelfOf(p: PhotoItem): ShelfKey | null {
  const name = normalize(p.name).replace(MEAT, " ").replace(NOT_SWEET, " ");
  const section = normalize(p.section).replace(NOT_SWEET, " ");
  if (/\badiciona(l|is)\b|\bextras?\b|\bacrescimo/.test(`${name} ${section}`)) return null;
  const type = typeOf(p);
  const shelf = type && TYPE_SHELF[type.slug];
  if (FOR_PET.test(name)) return "pet";
  if (!shelf && (isDrink(p) || (sells(p, "food") && DRINK.test(section) && !p.section.includes("+") && !/\bcombos?\b/.test(section)))) return null;
  // crepe de chocolate, pastel de banana, tapioca doce
  if (shelf === "fome" && (SWEET.test(name) || SWEET.test(section))) return "doce";
  if (WEAR.test(name) && sells(p, "worn")) return "vestir";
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

/** loja aberta e recebendo pedidos */
const live = (p: PhotoItem) => openNow(p.store);
/** dá para pedir agora: loja recebendo pedidos e produto dentro do horário dele */
const ready = (p: PhotoItem) => live(p) && !p.off;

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
        n(live(b.p)) - n(live(a.p)) ||
        n(ready(b.p)) - n(ready(a.p)) ||
        b.p.orders - a.p.orders ||
        n(clear(b.p)) - n(clear(a.p)) ||
        n(b.p.featured) - n(a.p.featured) ||
        a.i - b.i,
    )
    .map((x) => x.p);
  // um lugar por produto: fica o do primeiro e, com os mesmos pedidos, o tamanho mais em conta
  const spots = new Map<string, { item: T }[]>();
  const kept: { item: T }[] = [];
  for (const p of sorted) {
    const k = sameThing(p);
    const same = spots.get(k) ?? [];
    const spot = same.find((s) => !twoPieces(s.item, p));
    if (!spot) {
      const fresh = { item: p };
      spots.set(k, [...same, fresh]);
      kept.push(fresh);
      // o quilo não se compara com o item inteiro: R$ 60,00 o kg não é mais em conta que o bolo de R$ 80,00
    } else if (p.orders === spot.item.orders && ready(p) === ready(spot.item) && p.unit === spot.item.unit && p.price > 0 && p.price < spot.item.price) spot.item = p;
  }
  const unique = kept.map((s) => s.item);
  // abertas primeiro também depois de intercalar
  const mix = (l: T[]) => spread(spread(l, (p) => `${p.store.id}:${typeOf(p)?.slug ?? p.id}`), (p) => p.store.id);
  return [...mix(unique.filter(ready)), ...mix(unique.filter((p) => live(p) && !ready(p))), ...mix(unique.filter((p) => !live(p)))];
}

/** fileiras no Início: as fotos são grandes, e com mais que isso a lista de lojas fica longe */
export const HOME_SHELVES = 3;
/** abaixo disso a prateleira parece vazia: não aparece */
export const SHELF_MIN = 3;
/** quadros do topo do Início: cada um é uma loja */
const HERO_MAX = 8;
const TYPES_MIN = 3;

export type HomeShelves<T> = {
  /** fotos grandes do topo: uma por loja */
  hero: T[];
  /** "Escolha pela foto": um produto de exemplo por tipo */
  types: { slug: string; label: string; item: T }[];
  shelves: { key: ShelfKey; items: T[]; /** sobrou produto para a página da prateleira */ more: boolean }[];
  /** até 3 fotos de cada loja, para os cupons (sem repetir o topo quando dá) */
  byStore: Map<string, T[]>;
};

/** Foto limpa antes da arte com texto, dentro de cada grupo (dá para pedir, loja aberta, fechada); as lojas seguem se revezando */
function cleanFirst<T extends PhotoItem>(ranked: readonly T[]): T[] {
  const group = (p: T) => (ready(p) ? 0 : live(p) ? 2 : 4) + Number(Boolean(p.flyer));
  return [0, 1, 2, 3, 4, 5].flatMap((g) => spread(ranked.filter((p) => group(p) === g), (p) => p.store.id));
}

const foodOrSweet = new Set<ShelfKey | null>(["fome", "doce"]);

/** Monta o Início a partir de todos os produtos com foto da cidade */
export function buildHomeShelves<T extends PhotoItem>(all: readonly T[], { perShelf = 8 } = {}): HomeShelves<T> {
  const ranked = rankPhotos(all.filter((p) => p.imageUrl));
  const shelf = new Map(ranked.map((p) => [p.id, shelfOf(p)]));

  // topo: uma foto por loja; comida e doce puxam mais o olho, então vêm antes (dentro de aberta/fechada)
  const hero: T[] = [];
  const heroStores = new Set<string>();
  const inHeroOrder = [...ranked].sort(
    (a, b) =>
      Number(ready(b)) - Number(ready(a)) ||
      Number(live(b)) - Number(live(a)) ||
      Number(Boolean(a.flyer)) - Number(Boolean(b.flyer)) ||
      Number(foodOrSweet.has(shelf.get(b.id)!)) - Number(foodOrSweet.has(shelf.get(a.id)!)),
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
  // aberta com foto limpa na frente, depois aberta só com arte, depois fechada; no mais, a ordem fixa
  const lead = (p: T) => (live(p) ? Number(Boolean(p.flyer)) : 2);
  const shelves = SHELF_KEYS.filter((k) => (lists.get(k)?.length ?? 0) >= SHELF_MIN)
    .map((key) => {
      const list = lists.get(key)!;
      const fresh = list.filter((p) => !used.has(p.imageUrl));
      // a foto que está no topo não conta como sobra
      const pick = cleanFirst(fresh.length >= SHELF_MIN ? fresh : list);
      return { key, items: pick.slice(0, perShelf), more: pick.length > perShelf };
    })
    .sort((a, b) => lead(a.items[0]) - lead(b.items[0]))
    .slice(0, HOME_SHELVES);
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
    // garrafa de água, refrigerante e adicional não são a cara da loja: só entram se faltar foto
    const plain = (p: T) => !typeOf(p) && !shelf.get(p.id);
    const seen = new Set<string | null>();
    const order = [...own.filter((p) => !shown.has(p.imageUrl) && !used.has(p.imageUrl)), ...own.filter((p) => shown.has(p.imageUrl) && !used.has(p.imageUrl)), ...own.filter((p) => used.has(p.imageUrl))];
    const photos = order.filter((p) => !seen.has(p.imageUrl) && seen.add(p.imageUrl));
    // a capa mostra o que a loja mais tem, um de cada tipo: pastelaria abre com pastel, não com três sucos
    const kinds = new Map<string, T[]>();
    for (const p of photos.filter((x) => !plain(x))) {
      const k = typeOf(p)?.slug ?? shelf.get(p.id)!;
      kinds.set(k, [...(kinds.get(k) ?? []), p]);
    }
    const main = MAIN[own[0].store.category.slug];
    const family = (k: string) => (k === "cuidar" ? "care" : k === "vestir" ? "worn" : familyOf(k));
    const off = (k: string) => Number(Boolean(main) && family(k) !== main);
    const groups = [...kinds].sort(([a, x], [b, y]) => off(a) - off(b) || Number(a === "sucos") - Number(b === "sucos") || y.length - x.length).map(([, g]) => g);
    const cover = [0, 1, 2].flatMap((i) => groups.flatMap((g) => g[i] ?? []));
    byStore.set(id, [...cover, ...photos.filter(plain)].slice(0, 3));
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
