/* ==========================================================================
   Busca inteligente do PedeRino
   --------------------------------------------------------------------------
   - normalização sem acento/caixa, tokenização, stopwords PT-BR
   - plural→singular ("pizzarias"→"pizzaria", "rações"→"racao", "pães"→"pao")
   - tolerância a erros (Damerau-Levenshtein, limite por tamanho da palavra)
   - prefixo (digitação em andamento) e compostos ("pet shop"≈"petshop", "x-tudo")
   - sinônimos/intenção: mapa embutido + Category.keywords
   - pontuação ponderada por campo (nome > tags/categoria > produtos > descrição)
     com bônus de verificada, avaliação e aberta agora
   - intenções no texto ("aberto agora", "entrega", "barato", "cupom")
   - patrocinados (SEARCH_TOP) fixados no topo, "Você quis dizer…?"
   - índice em memória montado do banco, com TTL curto (60 s)
   ========================================================================== */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { createHash } from "node:crypto";
import { visibleStoreWhere } from "./billing";
import { rateLimit } from "./rate-limit";
import { normalize, splitTags } from "./utils";
import { onPublicCacheClear } from "./public-cache";
import {
  activeCouponWhere,
  couponHasUses,
  storeCardSelect,
  storeQuality,
  toStoreCard,
  type CategoryLite,
  type StoreCardData,
  type StoreCardRow,
} from "./queries/public";

/* ------------------------------------------------------------------------ */
/* Texto                                                                     */
/* ------------------------------------------------------------------------ */

export const STOPWORDS = new Set(
  (
    "a o as os um uma uns umas de da do das dos d e em no na nos nas num numa ao aos à às " +
    "para pra pro pros pras por pelo pela pelos pelas com sem que qual quais onde quem como " +
    "eu me mim meu minha meus minhas voce vc seu sua tem ter tenha ha quero queria preciso procuro procurando " +
    "busco buscar achar encontrar comprar compra loja lojas perto proximo proxima aqui ai la " +
    "rinopolis cidade bairro melhor melhores bom boa bons boas mais muito muita algum alguma alguem " +
    "ou se ja so tambem isso esse essa este esta the of and lugar lugares local"
  ).split(" "),
);

/** Palavras que terminam em "s" mas não são plural */
const NO_STEM = new Set(
  "jeans tenis lapis onibus oculos pires gratis simples ananas virus bonus atlas gas pes mes tres seis lens cuscuz arroz".split(" "),
);

/** plural → singular (heurística PT-BR, aplicada igualmente ao índice e à consulta) */
export function stem(w: string): string {
  if (w.length <= 3 || NO_STEM.has(w) || /\d/.test(w)) return w;
  if (w.endsWith("oes") || w.endsWith("aes")) return w.slice(0, -3) + "ao";
  if (w.endsWith("ais")) return w.slice(0, -3) + "al";
  if (w.endsWith("eis") && w.length > 4) return w.slice(0, -3) + "el";
  if (w.endsWith("ois")) return w.slice(0, -3) + "ol";
  if (w.endsWith("ns")) return w.slice(0, -2) + "m";
  if (w.endsWith("res") || w.endsWith("zes")) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return w.slice(0, -1);
  return w;
}

/** Expressões compostas reescritas da mesma forma no índice e na consulta */
const PHRASES: [RegExp, string][] = [
  [/\bcachorros? quentes?\b/g, "hotdog lanche"],
  [/\bhot dogs?\b/g, "hotdog"],
  [/\bpet ?shops?\b/g, "petshop"],
  [/\blava ?jatos?\b/g, "lavajato"],
  [/\bself ?services?\b/g, "selfservice"],
  [/\bdelivery\b/g, "entrega"],
  [/\bmilk ?shakes?\b/g, "milkshake"],
  [/\bsmart ?phones?\b/g, "smartphone"],
];

/** Tokens normalizados (sem acento, minúsculos). "x-tudo"/"x tudo" → "xtudo". */
export function tokenize(text: string): string[] {
  let s = normalize(text);
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  const words = s.split(" ").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === "x" && words[i + 1] && /^[a-z]/.test(words[i + 1])) {
      out.push("x" + words[++i]);
      continue;
    }
    out.push(w);
  }
  return out;
}

/** Distância Damerau-Levenshtein (OSA) com corte: retorna max+1 se passar do limite */
export function damerauLevenshtein(a: string, b: string, max = Infinity): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;
  let pp = new Array<number>(lb + 1).fill(0);
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  let cur = new Array<number>(lb + 1).fill(0);
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [pp, prev, cur] = [prev, cur, pp];
  }
  return prev[lb];
}

/** Erros tolerados conforme o tamanho da palavra */
export const maxTypos = (len: number) => (len <= 3 ? 0 : len <= 7 ? 1 : 2);

/** Qualidade (0..1) do casamento de um termo da consulta com um token do índice */
function termQuality(t: string, d: string): number {
  if (t === d) return 1;
  // digitação em andamento: "farm" → "farmacia"
  if (t.length >= 2 && d.startsWith(t)) return t.length >= 3 ? 0.6 + 0.32 * (t.length / d.length) : 0.45;
  // variação/derivado: "pizzaria" ↔ "pizza", "hamburgueria" ↔ "hamburguer"
  if (d.length >= 4 && t.startsWith(d) && t.length - d.length <= 4) return 0.72;
  const max = maxTypos(t.length);
  if (max > 0 && Math.abs(t.length - d.length) <= max) {
    const dist = damerauLevenshtein(t, d, max);
    // erros na 1ª letra são raros (exceto troca das duas primeiras)
    const sameStart = t[0] === d[0] || (t[0] === d[1] && t[1] === d[0]);
    if (dist <= max && sameStart) return dist === 1 ? 0.74 : 0.5;
  }
  // erro dentro de um prefixo: "farmc" → "farmacia"
  if (t.length >= 5 && d.length > t.length + 1 && t[0] === d[0]) {
    if (damerauLevenshtein(t, d.slice(0, t.length), 1) <= 1) return 0.48;
  }
  return 0;
}

/* ------------------------------------------------------------------------ */
/* Sinônimos e intenção                                                      */
/* ------------------------------------------------------------------------ */

const RAW_SYNONYMS: Record<string, string> = {
  remedio: "farmacia drogaria medicamento generico",
  medicamento: "farmacia drogaria remedio",
  farmacia: "drogaria remedio",
  drogaria: "farmacia",
  xtudo: "lanche hamburguer burger",
  xburguer: "lanche hamburguer burger",
  xsalada: "lanche hamburguer burger",
  xbacon: "lanche hamburguer burger",
  xis: "lanche hamburguer",
  hamburguer: "burger hamburgueria lanche smash",
  hamburger: "hamburguer burger lanche",
  burger: "hamburguer lanche",
  lanche: "lanchonete hamburguer pastel salgado",
  hotdog: "lanche",
  pizza: "pizzaria esfiha",
  pizzaria: "pizza",
  esfiha: "pizzaria",
  tenis: "calcado sapato",
  sapato: "calcado tenis",
  calcado: "tenis sapato chinelo",
  chinelo: "calcado",
  roupa: "moda vestuario boutique",
  vestido: "moda roupa",
  camiseta: "moda roupa",
  cabelo: "salao beleza cabeleireiro barbearia",
  cabeleireiro: "salao cabelo",
  salao: "beleza cabelo",
  corte: "cabelo barbearia salao",
  barba: "barbearia",
  unha: "manicure beleza",
  manicure: "unha beleza",
  celular: "smartphone eletronico assistencia",
  conserto: "assistencia reparo manutencao",
  reparo: "conserto assistencia manutencao",
  computador: "informatica notebook",
  racao: "pet petshop agropecuaria",
  cachorro: "pet cao petshop",
  cao: "cachorro pet",
  gato: "pet petshop",
  veterinario: "pet veterinaria",
  acai: "sorvete cupuacu",
  sorvete: "acai sorveteria",
  doce: "confeitaria bolo",
  bolo: "confeitaria padaria",
  mercado: "supermercado mercearia",
  supermercado: "mercado",
  pao: "padaria",
  cafe: "padaria cafeteria",
  carne: "acougue",
  churrasco: "espetinho carne acougue carvao",
  cerveja: "bebida bar",
  bebida: "cerveja refrigerante",
  comida: "restaurante marmita lanche",
  almoco: "restaurante marmita marmitex selfservice",
  janta: "restaurante pizza lanche",
  jantar: "restaurante pizza lanche",
  marmita: "marmitex restaurante",
  marmitex: "marmita restaurante",
  dentista: "odontologia clinica",
  oculos: "otica",
  medico: "clinica saude",
  mecanico: "oficina mecanica automotivo",
  oficina: "mecanica automotivo",
  carro: "automotivo oficina lavajato",
  moto: "automotivo oficina",
  pneu: "borracharia automotivo",
  presente: "bazar presentes",
  caderno: "papelaria",
  escolar: "papelaria",
  impressao: "grafica",
  eletricista: "servico eletrica",
  encanador: "hidraulica servico",
  construcao: "cimento tinta",
  movel: "moveis decoracao",
  sofa: "moveis",
  colchao: "moveis",
  semente: "agro agropecuaria",
};

/** chave(stem) → alternativas(stem) */
const SYNONYMS = new Map<string, string[]>(
  Object.entries(RAW_SYNONYMS).map(([k, v]) => [stem(k), [...new Set(v.split(" ").map(stem))]]),
);

export type SearchIntents = { open: boolean; delivery: boolean; cheap: boolean; coupon: boolean };

const INTENT_PATTERNS: [keyof SearchIntents, RegExp][] = [
  ["open", /\b(abert[oa]s?|funcionando|abre)( (agora|ja|hoje|now))?\b|\bagora\b|\b24 ?h(oras)?\b/g],
  ["delivery", /\b(com |que )?(entrega|entregas|entregam|entregar|tele ?entrega|disk|disque)( (em casa|gratis|rapida))?\b/g],
  ["cheap", /\b(barat[oa]s?|baratinh[oa]s?|em conta|preco baixo|economic[oa]s?|promocao|promocoes|oferta|ofertas)\b/g],
  ["coupon", /\b(cupom|cupons|cupon|desconto|descontos)\b/g],
];

/** Extrai intenções do texto e devolve o restante para a busca textual */
export function parseIntents(text: string): { rest: string; intents: SearchIntents } {
  let s = normalize(text);
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  const intents: SearchIntents = { open: false, delivery: false, cheap: false, coupon: false };
  for (const [key, re] of INTENT_PATTERNS) {
    s = s.replace(re, () => {
      intents[key] = true;
      return " ";
    });
  }
  return { rest: s.replace(/\s+/g, " ").trim(), intents };
}

/* ------------------------------------------------------------------------ */
/* Índice                                                                    */
/* ------------------------------------------------------------------------ */

type Field = { w: number; label: FieldLabel; tokens: string[] };
type FieldLabel = "name" | "tags" | "category" | "keywords" | "product" | "productMeta" | "tagline" | "coupon" | "hood" | "desc";

const W: Record<FieldLabel, number> = {
  name: 10,
  tags: 6,
  category: 6,
  keywords: 4,
  product: 4.5,
  productMeta: 2.5,
  tagline: 3,
  coupon: 2.5,
  hood: 2,
  desc: 1.5,
};

type ProductDoc = {
  id: string;
  name: string;
  section: string;
  price: number;
  promoPrice: number | null;
  fields: Field[];
};

type StoreDoc = {
  row: StoreCardRow;
  categoryId: string;
  tags: string[];
  tagTokens: string[][];
  nameNorm: string;
  tagsNorm: string;
  hasPromo: boolean;
  fields: Field[];
  products: ProductDoc[];
};

type CategoryDoc = CategoryLite & { id: string; count: number; fields: Field[] };

export type PopularSearch = { query: string; normalized: string; count: number };

export type SearchIndex = {
  builtAt: number;
  stores: StoreDoc[];
  categories: CategoryDoc[];
  /** stems presentes no índice */
  vocab: string[];
  vocabSet: Set<string>;
  /** palavra normalizada → frequência (para "Você quis dizer") */
  words: Map<string, number>;
  /** palavra normalizada → forma bonita com acento ("acai" → "açaí") */
  display: Map<string, string>;
  /** storeId → promotionId (SEARCH_TOP ativo) */
  sponsored: Map<string, string>;
  popular: PopularSearch[];
};

/**
 * Tokens (stems) únicos + compostos de palavras vizinhas ("pet shop" → "petshop").
 * Aceita várias frases (ex.: lista de tags) — compostos não cruzam frases.
 */
function fieldTokens(text: string | string[]): string[] {
  const out = new Set<string>();
  for (const phrase of Array.isArray(text) ? text : [text]) {
    const words = tokenize(phrase).filter((w) => !STOPWORDS.has(w));
    for (let i = 0; i < words.length; i++) {
      out.add(stem(words[i]));
      if (i + 1 < words.length && words[i].length + words[i + 1].length >= 5) out.add(stem(words[i] + words[i + 1]));
    }
  }
  return [...out];
}

const mkField = (label: FieldLabel, text: string | string[], w = W[label]): Field => ({
  w,
  label,
  tokens: fieldTokens(text),
});

function collectWords(text: string, words: Map<string, number>, display: Map<string, string>) {
  for (const raw of text.split(/[\s,;/()+\-–—.!?:]+/)) {
    const lower = raw.toLowerCase().trim();
    if (lower.length < 3 || /\d/.test(lower)) continue;
    const n = normalize(lower);
    if (!n || n.includes(" ") || STOPWORDS.has(n)) continue;
    words.set(n, (words.get(n) ?? 0) + 1);
    if (!display.has(n) || (display.get(n) === n && lower !== n)) display.set(n, lower);
  }
}

/** produtos por loja que entram no índice em memória */
const MAX_INDEXED_PRODUCTS = 600;

async function buildIndex(): Promise<SearchIndex> {
  const now = new Date();
  const visible = await visibleStoreWhere();
  const [rows, categories, promos, popular] = await Promise.all([
    db.store.findMany({
      where: visible,
      select: {
        ...storeCardSelect(now),
        categoryId: true,
        description: true,
        tags: true,
        category: { select: { slug: true, name: true, color: true, icon: true, keywords: true } },
        products: {
          where: { available: true },
          select: { id: true, name: true, section: true, tags: true, description: true, price: true, promoPrice: true },
          orderBy: { sortOrder: "asc" },
          // teto por loja: o índice fica pequeno mesmo com catálogo enorme (mercado, farmácia)
          take: MAX_INDEXED_PRODUCTS,
        },
        coupons: { where: activeCouponWhere(now), select: { title: true, code: true, maxUses: true, uses: true } },
      },
    }),
    db.category.findMany({
      where: { active: true },
      select: {
        id: true,
        slug: true,
        name: true,
        color: true,
        icon: true,
        keywords: true,
        _count: { select: { stores: { where: visible } } },
      },
      orderBy: { sortOrder: "asc" },
    }),
    db.promotion.findMany({
      where: {
        status: "ACTIVE",
        startsAt: { lte: now },
        endsAt: { gte: now },
        adProduct: { type: "SEARCH_TOP", active: true },
        store: visible,
      },
      select: { id: true, storeId: true },
      orderBy: { startsAt: "asc" },
    }),
    // conta VISITANTES distintos por termo (uma pessoa repetindo a busca não sobe o termo)
    db.$queryRaw<{ normalized: string; people: bigint }[]>`
      SELECT "normalized", COUNT(DISTINCT COALESCE("visitor", "userId", "id")) AS people
      FROM "SearchLog"
      WHERE "createdAt" >= ${new Date(now.getTime() - 30 * 86_400_000)} AND "resultsCount" > 0 AND length("normalized") BETWEEN 2 AND 40
      GROUP BY "normalized"
      HAVING COUNT(DISTINCT COALESCE("visitor", "userId", "id")) >= ${MIN_POPULAR_PEOPLE}
      ORDER BY people DESC
      LIMIT 16`,
  ]);

  const words = new Map<string, number>();
  const display = new Map<string, string>();
  const vocabSet = new Set<string>();
  const addVocab = (fields: Field[]) => fields.forEach((f) => f.tokens.forEach((t) => vocabSet.add(t)));

  const stores: StoreDoc[] = rows.map((full) => {
    // separa os campos de card (StoreCardRow) dos campos usados só na indexação
    const { products: rawProducts, coupons: rawCoupons, description, tags: rawTags, categoryId, ...cardRow } = full;
    const r = { ...full, products: rawProducts, coupons: rawCoupons, description, tags: rawTags };
    const tags = splitTags(r.tags);
    const keywords = splitTags(r.category.keywords);
    const coupons = r.coupons.filter(couponHasUses);
    const products: ProductDoc[] = r.products.map((p) => {
      const fields = [
        mkField("name", p.name),
        mkField("tags", splitTags(p.tags)),
        mkField("productMeta", p.section, 4),
        mkField("desc", p.description, 1.2),
      ];
      addVocab(fields);
      collectWords(`${p.name} ${p.section} ${p.tags}`, words, display);
      return { id: p.id, name: p.name, section: p.section, price: p.price, promoPrice: p.promoPrice, fields };
    });
    const fields: Field[] = [
      mkField("name", r.name),
      mkField("tags", tags),
      mkField("category", r.category.name),
      mkField("keywords", keywords),
      { w: W.product, label: "product", tokens: [...new Set(products.flatMap((p) => p.fields[0].tokens))] },
      {
        w: W.productMeta,
        label: "productMeta",
        tokens: [...new Set(products.flatMap((p) => [...p.fields[1].tokens, ...p.fields[2].tokens]))],
      },
      mkField("tagline", r.tagline),
      mkField("coupon", coupons.map((c) => c.title)),
      mkField("hood", r.neighborhood),
      mkField("desc", r.description),
    ];
    addVocab(fields);
    collectWords(`${r.name} ${r.tags} ${r.category.name} ${r.category.keywords} ${r.tagline} ${r.neighborhood}`, words, display);
    collectWords(r.description, words, display);
    return {
      row: { ...cardRow, category: { slug: r.category.slug, name: r.category.name, color: r.category.color, icon: r.category.icon } },
      categoryId,
      tags,
      tagTokens: tags.map((t) => fieldTokens(t)),
      nameNorm: normalize(r.name),
      tagsNorm: normalize(tags.join(" | ")),
      hasPromo: r.products.some((p) => p.promoPrice != null && p.promoPrice < p.price),
      fields,
      products,
    };
  });

  const cats: CategoryDoc[] = categories.map((c) => {
    const fields = [mkField("name", c.name), mkField("keywords", splitTags(c.keywords), 7)];
    addVocab(fields);
    collectWords(`${c.name} ${c.keywords}`, words, display);
    return { id: c.id, slug: c.slug, name: c.name, color: c.color, icon: c.icon, count: c._count.stores, fields };
  });

  for (const k of Object.keys(RAW_SYNONYMS)) if (!words.has(k)) words.set(k, 1);

  const sponsored = new Map<string, string>();
  for (const p of promos) if (!sponsored.has(p.storeId)) sponsored.set(p.storeId, p.id);

  return {
    builtAt: Date.now(),
    stores,
    categories: cats,
    vocab: [...vocabSet],
    vocabSet,
    words,
    display,
    sponsored,
    // só termos que ainda acham alguma coisa no catálogo de hoje
    popular: popular
      .filter((p) => p.normalized.split(" ").some((w) => vocabSet.has(w)))
      .map((p) => ({
        normalized: p.normalized,
        query: prettify(p.normalized, display),
        count: Number(p.people),
      })),
  };
}

/** "acai" → "açaí" usando as formas acentuadas vistas no índice */
function prettify(normalized: string, display: Map<string, string>) {
  return normalized
    .split(" ")
    .map((w) => display.get(w) ?? w)
    .join(" ");
}

/* --------------------------- cache com TTL curto -------------------------- */

const TTL_MS = 60_000;
type CacheSlot = { at: number; promise: Promise<SearchIndex>; last?: SearchIndex };
const G = globalThis as unknown as { __rsSearchIndex?: CacheSlot };

/** Índice em memória (60 s). Expirado: devolve o anterior e reconstrói em segundo plano. */
export async function getSearchIndex(): Promise<SearchIndex> {
  const slot = G.__rsSearchIndex;
  if (slot && Date.now() - slot.at < TTL_MS) return slot.promise;
  const promise = buildIndex();
  const next: CacheSlot = { at: Date.now(), promise, last: slot?.last };
  G.__rsSearchIndex = next;
  promise.then(
    (idx) => {
      next.last = idx;
    },
    (err) => {
      console.error("search index", err);
      if (G.__rsSearchIndex === next) G.__rsSearchIndex = slot?.last ? { at: Date.now() - TTL_MS + 5_000, promise: Promise.resolve(slot.last), last: slot.last } : undefined;
    },
  );
  if (slot?.last) return slot.last;
  return promise;
}

/** Força reconstrução na próxima busca (ex.: após editar uma loja) */
export function invalidateSearchIndex() {
  const slot = G.__rsSearchIndex;
  if (slot) slot.at = 0;
}
// toda alteração do painel/admin (revalidatePath) refaz o índice na próxima busca
onPublicCacheClear(invalidateSearchIndex);

/* ------------------------------------------------------------------------ */
/* Consulta                                                                  */
/* ------------------------------------------------------------------------ */

type QueryTerm = {
  raw: string;
  stem: string;
  /** token do índice → qualidade (0..1), já incluindo sinônimos */
  matches: Map<string, number>;
};

function expandTerm(idx: SearchIndex, raw: string): QueryTerm {
  const s = stem(raw);
  const matches = new Map<string, number>();
  const put = (tok: string, q: number) => {
    if (q > (matches.get(tok) ?? 0)) matches.set(tok, q);
  };
  for (const tok of idx.vocab) {
    const q = termQuality(s, tok);
    if (q > 0) put(tok, q);
  }
  // sinônimos: da chave exata ou de uma chave "quase igual" (erro de digitação)
  const alts = new Map<string, number>();
  for (const [key, list] of SYNONYMS) {
    const q = key === s ? 1 : termQuality(s, key);
    if (q < 0.7) continue;
    for (const alt of list) alts.set(alt, Math.max(alts.get(alt) ?? 0, q * 0.72));
  }
  for (const [alt, weight] of alts) {
    if (idx.vocabSet.has(alt)) put(alt, weight);
    for (const tok of idx.vocab) {
      if (tok !== alt && tok.length > alt.length && tok.startsWith(alt)) put(tok, weight * 0.85);
    }
  }
  return { raw, stem: s, matches };
}

type FieldHit = { score: number; label: FieldLabel; hits: string[] };

function scoreFields(fields: Field[], term: QueryTerm): { score: number; best: FieldHit | null; hits: string[] } {
  let best: FieldHit | null = null;
  let second = 0;
  const hits: string[] = [];
  for (const f of fields) {
    let q = 0;
    for (const tok of f.tokens) {
      const v = term.matches.get(tok);
      if (v) {
        hits.push(tok);
        if (v > q) q = v;
      }
    }
    if (!q) continue;
    const s = f.w * q;
    if (!best || s > best.score) {
      second = best?.score ?? 0;
      best = { score: s, label: f.label, hits: [] };
    } else if (s > second) second = s;
  }
  return { score: best ? best.score + 0.25 * second : 0, best, hits };
}

const MATCH_MIN = 1.5; // pontuação mínima para um termo contar como "encontrado"

export type HighlightPart = { text: string; hit: boolean };

/** Divide um texto em partes marcando as palavras que casaram com a busca */
export function highlightParts(text: string, hitStems: Set<string>): HighlightPart[] {
  if (!hitStems.size) return [{ text, hit: false }];
  const parts: HighlightPart[] = [];
  for (const piece of text.split(/(\s+|[-,/()])/)) {
    if (!piece) continue;
    const toks = tokenize(piece).map(stem);
    const hit = toks.length > 0 && toks.some((t) => hitStems.has(t));
    const last = parts[parts.length - 1];
    if (last && last.hit === hit) last.text += piece;
    else parts.push({ text: piece, hit });
  }
  return parts;
}

export type ProductHit = {
  id: string;
  name: string;
  parts: HighlightPart[];
  section: string;
  price: number;
  promoPrice: number | null;
  score: number;
  store: { id: string; slug: string; name: string; logoUrl: string | null; brandColor: string };
};

export type StoreHit = StoreCardData & {
  score: number;
  sponsored: boolean;
  promotionId: string | null;
  nameParts: HighlightPart[];
  matchedTags: string[];
  matchedProducts: ProductHit[];
  reason: string | null;
  /** casou só parte dos termos (mostrado como "relacionado") */
  related: boolean;
};

export type CategoryHit = CategoryLite & { id: string; count: number; score: number };

export type SearchOptions = {
  category?: string | null;
  open?: boolean;
  delivery?: boolean;
  coupon?: boolean;
  sort?: "relevancia" | "avaliacao" | "nome";
  limit?: number;
};

export type SearchResult = {
  query: string;
  normalized: string;
  terms: string[];
  intents: SearchIntents;
  stores: StoreHit[];
  products: ProductHit[];
  categories: CategoryHit[];
  total: number;
  didYouMean: string | null;
  correctedFrom: string | null;
  tookMs: number;
};

/** Termos de busca (sem stopwords/intenções), na forma normalizada */
export function queryTerms(rest: string): string[] {
  return tokenize(rest).filter((w) => !STOPWORDS.has(w) && (w.length > 1 || /\d/.test(w)));
}

function runSearch(idx: SearchIndex, query: string, opts: SearchOptions, now: Date): SearchResult {
  const t0 = performance.now();
  const { rest, intents } = parseIntents(query);
  const raws = queryTerms(rest);
  const terms = raws.map((r) => expandTerm(idx, r));
  const n = terms.length;

  const want = {
    open: Boolean(opts.open || intents.open),
    delivery: Boolean(opts.delivery || intents.delivery),
    coupon: Boolean(opts.coupon || intents.coupon),
  };

  type Scored = { doc: StoreDoc; card: StoreCardData; rel: number; coverage: number; hitStems: Set<string>; reason: string | null; products: ProductHit[] };
  const scored: Scored[] = [];
  const productHits: ProductHit[] = [];

  for (const doc of idx.stores) {
    const card = toStoreCard(doc.row, now);
    if (opts.category && card.category.slug !== opts.category) continue;
    if (want.open && !card.open) continue;
    if (want.delivery && !card.deliveryAvailable) continue;
    if (want.coupon && card.couponCount === 0) continue;

    const storeMini = { id: card.id, slug: card.slug, name: card.name, logoUrl: card.logoUrl, brandColor: card.brandColor };
    if (n === 0) {
      scored.push({ doc, card, rel: storeQuality(card), coverage: 1, hitStems: new Set(), reason: null, products: [] });
      continue;
    }

    let sum = 0;
    let matched = 0;
    const hitStems = new Set<string>();
    let topField: FieldHit | null = null;
    for (const term of terms) {
      const r = scoreFields(doc.fields, term);
      sum += r.score;
      if (r.score >= MATCH_MIN) {
        matched++;
        r.hits.forEach((h) => hitStems.add(h));
        if (r.best && (!topField || r.best.score > topField.score)) topField = r.best;
      }
    }

    // produtos da loja
    const prods: ProductHit[] = [];
    for (const p of doc.products) {
      let pSum = 0;
      let pMatched = 0;
      let strong = false;
      const pHits = new Set<string>();
      for (const term of terms) {
        const r = scoreFields(p.fields, term);
        pSum += r.score;
        if (r.score >= 3) {
          pMatched++;
          r.hits.forEach((h) => pHits.add(h));
          if (r.best && r.best.label !== "desc" && r.score >= 5) strong = true;
        }
      }
      const pCov = pMatched / n;
      if (!strong || pCov < 0.5) continue;
      prods.push({
        id: p.id,
        name: p.name,
        parts: highlightParts(p.name, pHits),
        section: p.section,
        price: p.price,
        promoPrice: p.promoPrice,
        score: pSum * (0.3 + 0.7 * pCov * pCov),
        store: storeMini,
      });
    }
    prods.sort((a, b) => b.score - a.score);

    if (matched === 0) continue;
    const coverage = matched / n;
    if (n >= 2 && coverage < 0.5) continue;

    let rel = sum * (0.35 + 0.65 * coverage * coverage);
    // frase inteira no nome/tags
    const phrase = raws.join(" ");
    if (n >= 2 && (doc.nameNorm.includes(phrase) || doc.tagsNorm.includes(phrase))) rel *= 1.25;
    // bônus: verificada, avaliação, aberta, intenção "barato"
    let boost = 1;
    if (card.verified) boost += 0.08;
    boost += Math.max(-0.1, Math.min(0.06, (card.ratingAvg - 4) * 0.06));
    boost += Math.min(0.05, card.ratingCount * 0.005);
    if (card.open) boost += 0.07;
    if (intents.cheap) boost += (card.priceLevel <= 1 ? 0.18 : card.priceLevel === 2 ? 0.05 : -0.08) + (doc.hasPromo ? 0.06 : 0);
    rel *= boost;

    const reason =
      topField?.label === "product" || topField?.label === "productMeta"
        ? prods[0]
          ? `Tem ${prods[0].name}`
          : null
        : topField?.label === "category" || topField?.label === "keywords"
          ? `Em ${card.category.name}`
          : topField?.label === "coupon"
            ? "Cupom ativo relacionado"
            : topField?.label === "hood"
              ? `No bairro ${card.neighborhood}`
              : null;

    scored.push({ doc, card, rel, coverage, hitStems, reason, products: prods });
    productHits.push(...prods.map((p) => ({ ...p, score: p.score + rel * 0.08 })));
  }

  // com resultados que cobrem todos os termos, os parciais viram "relacionados"
  let list = scored;
  const fullCount = n >= 2 ? scored.filter((s) => s.coverage === 1).length : 0;
  if (fullCount >= 3) list = scored.filter((s) => s.coverage === 1);

  const sort = opts.sort ?? "relevancia";
  list.sort((a, b) => {
    if (sort === "avaliacao") return b.card.ratingAvg - a.card.ratingAvg || b.card.ratingCount - a.card.ratingCount;
    if (sort === "nome") return a.card.name.localeCompare(b.card.name, "pt-BR");
    return b.coverage - a.coverage || b.rel - a.rel;
  });

  // patrocinados (SEARCH_TOP) que casaram com a busca vão para o topo
  const sponsoredIds = new Set<string>();
  if (n > 0 && sort === "relevancia") {
    const pinned = list.filter((s) => idx.sponsored.has(s.card.id) && s.coverage >= 0.5).slice(0, 2);
    pinned.forEach((s) => sponsoredIds.add(s.card.id));
    list = [...pinned, ...list.filter((s) => !sponsoredIds.has(s.card.id))];
  }

  const stores: StoreHit[] = list.slice(0, opts.limit ?? 60).map((s) => {
    const sponsored = sponsoredIds.has(s.card.id);
    return {
      ...s.card,
      score: Math.round(s.rel * 100) / 100,
      sponsored,
      promotionId: sponsored ? (idx.sponsored.get(s.card.id) ?? null) : null,
      nameParts: highlightParts(s.card.name, s.hitStems),
      matchedTags: s.doc.tags.filter((_, i) => s.doc.tagTokens[i].some((t) => s.hitStems.has(t))).slice(0, 3),
      matchedProducts: s.products.slice(0, 3),
      reason: s.reason,
      related: fullCount > 0 && s.coverage < 1,
    };
  });

  // categorias
  const categories: CategoryHit[] = [];
  if (n > 0) {
    for (const c of idx.categories) {
      let sum = 0;
      let matched = 0;
      for (const term of terms) {
        const r = scoreFields(c.fields, term);
        sum += r.score;
        if (r.score >= 4) matched++;
      }
      const cov = matched / n;
      if (matched === 0 || cov < 0.5 || c.count === 0) continue;
      categories.push({ id: c.id, slug: c.slug, name: c.name, color: c.color, icon: c.icon, count: c.count, score: sum * cov });
    }
    categories.sort((a, b) => b.score - a.score);
  }

  productHits.sort((a, b) => b.score - a.score);

  return {
    query,
    normalized: normalize(query),
    terms: raws,
    intents,
    stores,
    products: productHits.slice(0, 12),
    categories: categories.slice(0, 4),
    total: list.length,
    didYouMean: null,
    correctedFrom: null,
    tookMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}

/** Sugere a grafia mais provável para palavras que não existem no índice */
function correctQuery(idx: SearchIndex, query: string): string | null {
  const words = normalize(query).split(" ").filter(Boolean);
  let changed = false;
  const out = words.map((w) => {
    if (w.length < 3 || STOPWORDS.has(w) || /\d/.test(w) || idx.words.has(w) || idx.vocabSet.has(stem(w))) return w;
    const max = Math.max(1, maxTypos(w.length));
    let best: { word: string; dist: number; freq: number } | null = null;
    for (const [cand, freq] of idx.words) {
      if (Math.abs(cand.length - w.length) > max) continue;
      const d = damerauLevenshtein(w, cand, max);
      if (d > max) continue;
      if (!best || d < best.dist || (d === best.dist && freq > best.freq)) best = { word: cand, dist: d, freq };
    }
    if (!best) return w;
    changed = true;
    return best.word;
  });
  return changed ? prettify(out.join(" "), idx.display) : null;
}

/** Busca completa (página /buscar e API) */
export async function search(query: string, opts: SearchOptions = {}): Promise<SearchResult> {
  const idx = await getSearchIndex();
  const now = new Date();
  const q = query.trim().slice(0, 120);
  const result = runSearch(idx, q, opts, now);
  if (result.terms.length > 0 && result.stores.length < 3) {
    const corrected = correctQuery(idx, q);
    if (corrected && normalize(corrected) !== result.normalized) {
      if (result.stores.length === 0) {
        const retry = runSearch(idx, corrected, opts, now);
        if (retry.stores.length > 0) return { ...retry, correctedFrom: q };
      }
      result.didYouMean = corrected;
    }
  }
  return result;
}

/* ------------------------------ autocomplete ------------------------------ */

export type Suggestions = {
  query: string;
  queries: { label: string; kind: "popular" }[];
  categories: CategoryHit[];
  stores: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    category: string;
    open: boolean;
    sponsored: boolean;
    promotionId: string | null;
  }[];
  products: ProductHit[];
};

export async function suggest(query: string): Promise<Suggestions> {
  const idx = await getSearchIndex();
  const q = query.trim().slice(0, 80);
  const norm = normalize(q);
  if (!norm) {
    return {
      query: q,
      queries: idx.popular.slice(0, 8).map((p) => ({ label: p.query, kind: "popular" })),
      categories: [],
      stores: [],
      products: [],
    };
  }
  let r = runSearch(idx, q, { limit: 6 }, new Date());
  if (r.stores.length === 0 && r.categories.length === 0) {
    const corrected = correctQuery(idx, q);
    if (corrected) r = runSearch(idx, corrected, { limit: 6 }, new Date());
  }
  const queries = idx.popular
    .filter((p) => p.normalized !== norm && (p.normalized.startsWith(norm) || p.normalized.includes(` ${norm}`)))
    .slice(0, 3)
    .map((p) => ({ label: p.query, kind: "popular" as const }));
  return {
    query: q,
    queries,
    categories: r.categories.slice(0, 3),
    stores: r.stores.slice(0, 5).map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      logoUrl: s.logoUrl,
      brandColor: s.brandColor,
      category: s.category.name,
      open: s.open,
      sponsored: s.sponsored,
      promotionId: s.promotionId,
    })),
    products: r.products.slice(0, 4),
  };
}

/** Buscas populares (últimos 30 dias, com resultado) */
export async function popularSearches(limit = 8): Promise<PopularSearch[]> {
  const idx = await getSearchIndex();
  return idx.popular.slice(0, limit);
}

/** Pessoas diferentes que precisam ter buscado o termo para ele virar "popular" */
const MIN_POPULAR_PEOPLE = Number(process.env.MIN_POPULAR_PEOPLE ?? 2);

/** Hash do IP com o segredo do app: identifica o visitante sem guardar o IP (LGPD). */
function visitorHash(ip: string) {
  return createHash("sha256")
    .update(`${process.env.AUTH_SECRET}|${ip}`)
    .digest("hex")
    .slice(0, 24);
}

/** Registra a busca em SearchLog (com limite por visitante). Nunca lança erro. */
export async function logSearch(query: string, resultsCount: number, userId?: string | null, ip?: string) {
  const q = query.trim().slice(0, 120);
  if (!q) return;
  try {
    const normalized = normalize(q);
    if (!normalized) return;
    const visitor = ip ? visitorHash(ip) : null;
    if (visitor) {
      // no máx. 40 buscas registradas por visitante a cada 10 min, e o mesmo termo 1x por hora
      const [burst, same] = await Promise.all([
        rateLimit(`search:${visitor}`, 40, 10 * 60),
        rateLimit(`search:${visitor}:${normalized.slice(0, 60)}`, 1, 60 * 60),
      ]);
      if (!burst.ok || !same.ok) return;
    }
    const data: Prisma.SearchLogUncheckedCreateInput = {
      query: q,
      normalized,
      resultsCount,
      userId: userId ?? null,
      visitor,
    };
    await db.searchLog.create({ data });
  } catch (e) {
    console.error("logSearch", e);
  }
}
