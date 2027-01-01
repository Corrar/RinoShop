import { parseMoney } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { oneLine } from "./letters";

/**
 * Dados que a página já traz prontos: JSON-LD (o que ela conta aos buscadores) e o JSON que ela usa para se montar.
 * Só interessa o que tem nome e preço. Nada aqui é executado, e todo laço tem teto.
 */

export type JsonItem = { section: string; name: string; about: string; /** "R$ 18,00", "de R$ 30,00 por R$ 25,00" ou "" */ price: string; photo?: string; /** "Adicionais: Bacon | R$ 3,00" */ options: string[] };

const MAX_NODES = 200_000;
const MAX_ITEMS = 1_000;
const MAX_DEPTH = 40;

const WORTH = /price|pre[cç]o|valor|amount|"@type"/i;
/* as chaves chegam sem acento, maiúscula nem sublinhado */
const NAME = ["name", "nome", "title", "titulo", "productname", "nomeproduto", "label"];
const ABOUT = ["description", "descricao", "shortdescription", "details", "detalhes", "ingredientes", "subtitle"];
const PRICE = ["price", "preco", "valor", "unitprice", "precovenda", "valorvenda", "sellingprice", "finalprice", "amount", "pricecents", "priceincents", "precoemcentavos", "lowprice"];
const PROMO = ["promoprice", "promotionalprice", "precopromocional", "valorpromocional", "saleprice", "discountprice", "precopromo"];
const FULL = ["listprice", "originalprice", "compareatprice", "regularprice", "precode", "oldprice"];
const PHOTO = ["image", "imagem", "foto", "photo", "imageurl", "urlimagem", "thumbnail", "picture", "images", "imagens", "fotos", "photos", "featuredimage"];
/** o que fala da página ou de outra pessoa, não do que se vende */
const SKIP = new Set(["review", "reviews", "aggregaterating", "brand", "author", "publisher", "address", "breadcrumb", "seller", "shipping", "shippingdetails", "payment", "paymentmethods", "plan", "plans"]);
const LD_ITEM = /^(Product|ProductGroup|MenuItem|Service)$/;
const LD_SECTION = /^(MenuSection|OfferCatalog|Menu|ItemList)$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v != null && typeof v === "object" && !Array.isArray(v);

/* ------------------------------ achar o JSON ------------------------------ */

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try {
      // JSON-LD escrito à mão costuma ter quebra de linha dentro das aspas
      return JSON.parse(text.replace(/[\x00-\x1f]+/g, " "));
    } catch {
      return null;
    }
  }
}

/** Onde fecha o que abre em `at`; -1 = não fecha */
function closing(text: string, at: number): number {
  let deep = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
    } else if (c === "{" || c === "[") deep++;
    else if ((c === "}" || c === "]") && --deep === 0) return i + 1;
  }
  return -1;
}

/** `window.__ESTADO__ = {"itens": …};`: só o que já é JSON, lido uma vez do começo ao fim */
function assigned(text: string): unknown[] {
  const out: unknown[] = [];
  for (let i = text.indexOf("="); i >= 0; i = text.indexOf("=", i)) {
    i++;
    while (text[i] === " " || text[i] === "\n") i++;
    // depois de "{" ou "[" o JSON abre aspas ou outro; código abre um nome
    if (!/^[{[]\s{0,20}["{[]/.test(text.slice(i, i + 24))) continue;
    const end = closing(text, i);
    if (end < 0) break;
    const value = parse(text.slice(i, end));
    if (value != null) out.push(value);
    i = end;
  }
  return out;
}

const FLIGHT = "self.__next_f.push(";
function roots(scripts: readonly string[]): unknown[] {
  const out: unknown[] = [];
  let flight = "";
  for (const raw of scripts) {
    const text = raw.trim();
    if (text.startsWith(FLIGHT)) {
      const piece = parse(text.slice(FLIGHT.length, text.lastIndexOf(")")));
      if (Array.isArray(piece) && typeof piece[1] === "string") flight += piece[1];
    } else if (WORTH.test(text)) out.push(...(text[0] === "{" || text[0] === "[" ? [parse(text)] : assigned(text)));
  }
  // página em Next: uma linha por pedaço, "1a:{…}"
  for (const row of flight.split("\n")) {
    const at = row.indexOf(":") + 1;
    if (at > 0 && at < 12 && (row[at] === "{" || row[at] === "[") && WORTH.test(row)) out.push(parse(row.slice(at)));
  }
  return out;
}

/* ------------------------------ achatar ------------------------------ */

/** `exact` = o preço já veio com centavos certos (texto, ou chave que diz "cents") */
type Price = { value: number; exact: boolean };
function readPrice(v: unknown, key = ""): Price | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? (key.includes("cent") ? { value: v / 100, exact: true } : { value: v, exact: !Number.isInteger(v) }) : null;
  if (typeof v === "string") {
    const text = v.replace(/BRL/i, "").trim();
    const cents = /\d/.test(text) ? parseMoney(text) : Number.NaN;
    return Number.isFinite(cents) && cents >= 0 ? { value: cents / 100, exact: /[.,]\d{2}$/.test(text) || text.includes("$") } : null;
  }
  if (!isObj(v)) return null;
  for (const [k, inner] of Object.entries(v)) {
    const plain = k.toLowerCase();
    const p = ["value", "amount", "price", "preco", "valor", "lowprice", "centamount"].includes(plain) && !isObj(inner) ? readPrice(inner, plain) : null;
    if (p) return p;
  }
  return null;
}

const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const textOf = (v: unknown, max: number) => (typeof v === "string" ? oneLine(v.slice(0, 5_000).replace(/<[^>]{0,500}>/g, " ")).slice(0, max).trim() : "");

function photoOf(v: unknown, depth = 0): string | undefined {
  if (typeof v === "string") return /^(https?:\/\/|\/)\S+$/.test(v) ? v : undefined;
  if (depth > 3) return undefined;
  if (Array.isArray(v)) return photoOf(v[0], depth + 1);
  return isObj(v) ? [v.url, v.src, v.contentUrl, v.original, v.large, v.medium].map((x) => photoOf(x, depth + 1)).find(Boolean) : undefined;
}

type Found = Omit<JsonItem, "price" | "options"> & { price: Price | null; full: Price | null; options: { group: string; name: string; price: Price | null }[] };

/** Os itens com nome e preço, na ordem, sem repetir */
export function jsonItems(scripts: readonly string[]): JsonItem[] {
  const items: Found[] = [];
  const seen = new Set<string>();
  let nodes = 0;

  const visit = (node: unknown, section: string, owner: Found | null, depth: number, table: unknown[] | null) => {
    if (depth > MAX_DEPTH || ++nodes > MAX_NODES || items.length >= MAX_ITEMS) return;
    if (Array.isArray(node)) {
      for (const v of node) visit(v, section, owner, depth + 1, table);
      return;
    }
    if (!isObj(node)) return;
    const type = [node["@type"]].flat().find((t): t is string => typeof t === "string") ?? "";
    // oferta do catálogo: o preço está nela, e o nome, dentro
    const self: Obj = isObj(node.itemOffered) ? { ...node.itemOffered, offers: node.offers ?? node.price ?? node.priceSpecification } : node;
    // Nuxt guarda a posição de cada valor numa lista única, em vez do valor
    const at = (v: unknown) => (table && typeof v === "number" && Number.isInteger(v) ? table[v] : v);
    const keys = new Map(Object.entries(self).map(([k, v]) => [normalize(k).replace(/\s/g, ""), at(v)] as const));
    const first = <T,>(list: string[], read: (v: unknown, k: string) => T | null | undefined | ""): T | undefined => {
      for (const k of list) {
        const got = keys.has(k) ? read(keys.get(k), k) : null;
        if (got) return got;
      }
      return undefined;
    };
    const name = first(NAME, (v) => textOf(v, 120));
    const offer = keys.get("offers");
    const normal = first(PRICE, readPrice) ?? readPrice(Array.isArray(offer) ? offer[0] : offer, "price") ?? undefined;
    const promo = first(PROMO, readPrice);
    const kind = [self["@type"]].flat().find((t): t is string => typeof t === "string") ?? type;
    const sold = Boolean(name) && (normal != null || promo != null || LD_ITEM.test(kind));

    let inside = owner;
    let title = section;
    if (sold && owner) {
      // com preço, dentro de outro item: tamanho, adicional ou complemento dele
      if (owner.options.length < 60) owner.options.push({ group: section === owner.section ? "" : section, name: name!, price: promo?.value ? promo : (normal ?? null) });
      return;
    }
    if (sold) {
      const price = promo?.value && (!normal?.value || promo.value < normal.value) ? promo : (normal ?? null);
      const before = price === promo ? normal : first(FULL, readPrice);
      const item: Found = { section, name: name!, about: first(ABOUT, (v) => textOf(v, 300)) ?? "", price, full: before && price && before.value > price.value ? before : null, photo: first(PHOTO, (v) => photoOf(v)), options: [] };
      const key = `${normalize(item.name)}|${price?.value ?? ""}|${normalize(section)}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
      inside = item;
    } else if (name && (type ? LD_SECTION.test(type) : Object.values(node).some((v) => Array.isArray(v) && isObj(v[0])))) title = name;
    for (const [k, v] of Object.entries(self)) {
      const plain = normalize(k).replace(/\s/g, "");
      if (v == null || typeof v !== "object" || SKIP.has(plain) || PHOTO.includes(plain) || (sold && (plain === "offers" || PRICE.includes(plain)))) continue;
      visit(v, title, inside, depth + 1, table);
    }
  };
  for (const root of roots(scripts)) {
    const table = Array.isArray(root) && root.length > 10 && root.some((x) => isObj(x) && Object.values(x).length > 0 && Object.values(x).every((v) => typeof v === "number")) ? root : null;
    visit(root, "", null, 0, table);
  }

  // só números inteiros e altos: podem ser centavos ("1890") ou reais. Quem decide é a loja
  const plain = items.flatMap((x) => (x.price && !x.price.exact && x.price.value > 0 ? [x.price.value] : []));
  const unsure = plain.length > 0 && plain.every((v) => v >= 100) && [...plain].sort((a, b) => a - b)[plain.length >> 1] >= 500;
  const show = (p: Price | null) => (!p?.value ? "" : unsure && !p.exact ? `preço incerto: ${brl(p.value / 100)} ou ${brl(p.value)}` : brl(p.value));
  return items.map((x) => ({
    section: x.section,
    name: x.name,
    about: normalize(x.about) === normalize(x.name) ? "" : x.about,
    price: x.full && show(x.price) ? `de ${show(x.full)} por ${show(x.price)}` : show(x.price),
    ...(x.photo ? { photo: x.photo } : {}),
    options: x.options.map((o) => [[o.group, o.name].filter(Boolean).join(": "), show(o.price)].filter(Boolean).join(" | ")),
  }));
}
