import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { createHash } from "node:crypto";
import { rateLimit } from "./rate-limit";
import { openNow } from "./hours";
import type { PriceExtra } from "./list-price";
import { normalize } from "./utils";
import { isNoiseSearch } from "./search-noise";
import { mergePopular } from "./search-popular";
import { SERVED_CITIES, type ServedCity } from "./served-cities";
import { storeQuality, toStoreCard, type CategoryLite, type StoreCardData } from "./queries/public";
import { STOPWORDS, stem, tokenize, damerauLevenshtein, maxTypos, termQuality, ROOTS, SHOP_WORDS, sameTrade, SYNONYMS, parseIntents, withoutTimeWords, type SearchIntents } from "./search-text";
import { prettify, getSearchIndex, type Field, type FieldLabel, type StoreDoc, type PopularSearch, type SearchIndex } from "./search-index";

// quem importa de "@/lib/search" continua achando tudo aqui
export { invalidateSearchIndex } from "./search-index";
export { getSearchIndex, STOPWORDS, stem, tokenize, damerauLevenshtein, maxTypos, parseIntents };
export type { PopularSearch, SearchIndex, SearchIntents };

/* ==========================================================================
   Busca inteligente do Vitraa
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

   Arquivos: search-text.ts (texto, sinônimos, intenções), search-index.ts
   (índice em memória) e este (consulta, sugestões e registro das buscas).
   ========================================================================== */

type QueryTerm = {
  raw: string;
  stem: string;
  /** token do índice → qualidade (0..1), já incluindo sinônimos */
  matches: Map<string, number>;
  /** palavra completa de até 3 letras: "bar" é bar, não o começo de "barbearia" */
  short: boolean;
};

function expandTerm(idx: SearchIndex, raw: string): QueryTerm {
  const s = stem(raw);
  const matches = new Map<string, number>();
  const put = (tok: string, q: number) => {
    if (q > (matches.get(tok) ?? 0)) matches.set(tok, q);
  };
  // palavra que existe inteira nas lojas, ou que o app conhece, está completa e escrita certo
  const known = idx.vocabSet.has(s) || SYNONYMS.has(s);
  const short = known && s.length <= 3;
  for (const tok of idx.vocab) {
    const q = termQuality(s, tok);
    if (q > 0) put(tok, short && tok !== s ? q / 2 : q);
  }
  // sinônimos: da chave exata ou, se a palavra é desconhecida, de uma chave "quase igual" (erro de digitação)
  const alts = new Map<string, number>();
  for (const [key, list] of SYNONYMS) {
    const q = key === s ? 1 : known ? 0 : termQuality(s, key);
    if (q < 0.7) continue;
    for (const alt of list) alts.set(alt, Math.max(alts.get(alt) ?? 0, q * 0.72));
  }
  for (const [alt, weight] of alts) {
    if (idx.vocabSet.has(alt)) put(alt, weight);
    // sinônimo curto vale só como palavra inteira: "bar" não é o começo de "barba"
    if (alt.length < 4) continue;
    for (const tok of idx.vocab) {
      if (tok !== alt && tok.length > alt.length && tok.startsWith(alt)) put(tok, weight * 0.85);
    }
  }
  return { raw, stem: s, matches, short };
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

/** Mesma família: "veterinária" e "veterinário", "costureira" e "costura". "chaveiro" e "chuveiro", "médico" e "medicamento" não são. */
const sameFamily = (a: string, b: string) => a.length >= 5 && a.slice(0, 5) === b.slice(0, 5) && Math.abs(a.length - b.length) <= 4;

/** De onde veio o acerto: ramo da loja, item à venda, bairro, carona (palavra de outro ramo) ou nada */
type Evidence = "kind" | "item" | "place" | "ride" | "none";

function evidenceOf(doc: StoreDoc, t: QueryTerm): Evidence {
  // "centro" é o bairro, mesmo em quem se chama Mercado Centro
  if (doc.fields.some((f) => f.label === "hood" && f.tokens.includes(t.stem))) return "place";
  // palavra que existe na busca foi escrita certo: "chaveiro" não é erro de digitação de "chuveiro"
  const known = t.short || t.matches.get(t.stem) === 1;
  const alts = SYNONYMS.get(t.stem) ?? [];
  const near = (tok: string) => (t.short ? tok === t.stem : tok.startsWith(t.stem)) || t.stem.startsWith(tok);
  const hit = (tok: string) => {
    if (!t.matches.has(tok)) return false;
    if (near(tok)) return true;
    // "serviço" é sinônimo de eletricista e de encanador: não diz qual deles a loja é
    if (tok === "servico") return !known;
    return !known || alts.some((a) => tok.startsWith(a));
  };
  // no que a própria loja escreveu vale também a mesma família, o sinônimo ao contrário e o ramo com outro nome (frete e carreto)
  const ownHit = (tok: string) =>
    hit(tok) || (tok !== "servico" && (sameFamily(t.stem, tok) || !!SYNONYMS.get(tok)?.includes(t.stem) || sameTrade(t.stem, tok)));
  if ([...doc.kind].some(ownHit)) return "kind";
  const labels = new Set(doc.fields.filter((f) => f.tokens.some(f.label === "keywords" || f.label === "category" ? hit : ownHit)).map((f) => f.label));
  if (labels.has("category") || labels.has("tagline")) return "kind";
  // "Restaurante e pizzaria" na descrição diz o que a loja é; "pastel, pizza e crepe" diz o que ela vende
  if (doc.fields.some((f) => f.label === "desc" && f.tokens.some((tok) => ROOTS.has(tok) && hit(tok)))) return "kind";
  if (labels.has("product") || labels.has("productMeta") || labels.has("desc") || labels.has("coupon")) return "item";
  return labels.has("keywords") ? "ride" : "none";
}

/** "serviço de chaveiro": o que importa é o chaveiro */
const mainTerms = (terms: QueryTerm[]) => (terms.length > 1 ? terms.filter((t) => t.stem !== "servico") : terms);

/**
 * A loja é mesmo o que a pessoa procurou? Na dúvida, sim. Só não é quando veio de carona numa categoria
 * que mistura ramos (chaveiro → engenheiro, os dois em Serviços) ou quando a busca é um tipo de loja e
 * ela só vende o item (pizzaria → pastelaria que tem pizza).
 */
function fitsQuery(doc: StoreDoc, terms: QueryTerm[]): boolean {
  const main = mainTerms(terms);
  const found = main.map((t) => evidenceOf(doc, t));
  // um dos ramos pedidos já basta: "frete e mudança", "pizza e hambúrguer"
  if (found.includes("kind")) return true;
  // "centro" sozinho: a pessoa quer o bairro; "pizza calabresa": quer o item
  if (found.every((e) => e === "place")) return true;
  if (found.length > 1 && found.every((e) => e === "item")) return true;
  const shop = (t: QueryTerm) => SHOP_WORDS.has(t.stem) || (t.matches.get(t.stem) !== 1 && [...SHOP_WORDS].some((w) => termQuality(t.stem, w) >= 0.74));
  if (found.some((e, i) => e === "ride" || (e === "item" && shop(main[i])))) return false;
  return found.includes("item");
}

/** Anúncio de topo: a loja é do ramo procurado ou vende o item ("apareça primeiro quando buscarem pelo que você vende") */
const sellsQuery = (doc: StoreDoc, terms: QueryTerm[]) => fitsQuery(doc, terms) || mainTerms(terms).some((t) => evidenceOf(doc, t) === "item");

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

export type ProductHit = PriceExtra & {
  id: string;
  name: string;
  parts: HighlightPart[];
  section: string;
  price: number;
  promoPrice: number | null;
  priceType: string;
  /** veículo de garagem: abre a ficha (?veiculo=) */
  vehicle?: true;
  imageUrl?: string | null;
  /** só nos veículos */
  emoji?: string;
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
  /** é o que a pessoa procurou; false = veio de carona (ver `fitsQuery`) */
  fits: boolean;
};

export type CategoryHit = CategoryLite & { id: string; count: number; score: number };

export type SearchOptions = {
  category?: string | null;
  open?: boolean;
  delivery?: boolean;
  coupon?: boolean;
  sort?: "relevancia" | "avaliacao" | "nome";
  limit?: number;
  /** outra cidade atendida; sem ela, a que está escolhida no app */
  city?: ServedCity;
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
  /** quantas do total são só "relacionadas" (casaram parte dos termos) */
  relatedTotal: number;
  /** alguma loja da cidade é mesmo o que a pessoa procurou, ainda que tenha ficado fora da lista */
  fit: boolean;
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
    // a categoria vale como principal ou segunda (igual à página da categoria)
    if (opts.category && card.category.slug !== opts.category && card.extraCategorySlug !== opts.category) continue;
    if (want.open && !openNow(card)) continue;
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
      // remédio de receita não vira vitrine (Anvisa): a loja ainda aparece, o item não
      if (p.rx) continue;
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
        priceType: p.priceType,
        unit: p.unit,
        max: p.max,
        pack: p.pack,
        about: p.about,
        imageUrl: p.imageUrl,
        ...(p.vehicle ? { vehicle: true as const, emoji: p.emoji } : {}),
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
    if (openNow(card)) boost += 0.07;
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

  // busca pelo nome de uma loja ("pizzaria quente"): os itens são só dessa(s) loja(s);
  // senão "pizzaria" casa com "pizza" e a lista (e as lojas relacionadas) mostram itens de outra pizzaria
  const namePhrase = raws.join(" ");
  const named = n >= 2 ? new Set(scored.filter((s) => s.doc.nameNorm.includes(namePhrase)).map((s) => s.card.id)) : null;
  const itemsFrom = (id: string) => !named?.size || named.has(id);

  // com resultados que cobrem todos os termos, os parciais viram "relacionados"
  let list = scored;
  const fullCount = n >= 2 ? scored.filter((s) => s.coverage === 1).length : 0;
  if (fullCount >= 3) list = scored.filter((s) => s.coverage === 1);
  // só "promoção", "ofertas", "barato": quem tem item em promoção, promoção do dia ou cupom, se houver alguém
  if (n === 0 && intents.cheap) {
    const deals = scored.filter((s) => s.doc.hasPromo || s.card.couponCount > 0 || s.card.todayDeal);
    if (deals.length) list = deals;
  }

  const sort = opts.sort ?? "relevancia";
  list.sort((a, b) => {
    if (sort === "avaliacao") return b.card.ratingAvg - a.card.ratingAvg || b.card.ratingCount - a.card.ratingCount;
    if (sort === "nome") return a.card.name.localeCompare(b.card.name, "pt-BR");
    return b.coverage - a.coverage || b.rel - a.rel;
  });

  // patrocinados (SEARCH_TOP) que vendem o que a pessoa procurou vão para o topo: todos, porque cada vaga foi paga.
  // Quem casou só de raspão fica no lugar dele, sem a marca de patrocinado
  const sponsoredIds = new Set<string>();
  if (n > 0 && sort === "relevancia") {
    const pinned = list.filter((s) => idx.sponsored.has(s.card.id) && s.coverage >= 0.5 && sellsQuery(s.doc, terms));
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
      matchedProducts: itemsFrom(s.card.id) ? s.products.slice(0, 3) : [],
      reason: s.reason,
      related: fullCount > 0 && s.coverage < 1,
      fits: fitsQuery(s.doc, terms),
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

  const itemHits = productHits.filter((p) => itemsFrom(p.store.id));
  itemHits.sort((a, b) => b.score - a.score);

  return {
    query,
    normalized: normalize(query),
    terms: raws,
    intents,
    stores,
    products: itemHits.slice(0, 12),
    categories: categories.slice(0, 4),
    total: list.length,
    fit: scored.some((s) => fitsQuery(s.doc, terms)),
    relatedTotal: fullCount > 0 ? list.filter((s) => s.coverage < 1).length : 0,
    didYouMean: null,
    correctedFrom: null,
    tookMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}

/** "pizza hoje à noite": o índice não tem dia nem hora; se não achou nada, procura sem eles */
function runSearchAnyTime(idx: SearchIndex, query: string, opts: SearchOptions, now: Date): SearchResult {
  const result = runSearch(idx, query, opts, now);
  const left = result.terms.length && !result.stores.length ? withoutTimeWords(query) : null;
  if (!left) return result;
  const retry = runSearch(idx, left, opts, now);
  return retry.stores.length ? { ...retry, query: result.query, normalized: result.normalized } : result;
}

/** Sugere a grafia mais provável para palavras que não existem no índice */
function correctQuery(idx: SearchIndex, query: string): string | null {
  // palavra que virou pedido está escrita certo: "barata" não é "batata" com erro
  const kept = new Set(parseIntents(query).rest.split(" "));
  const words = normalize(query).split(" ").filter(Boolean);
  let changed = false;
  const out = words.map((w) => {
    if (!kept.has(w) || w.length < 3 || STOPWORDS.has(w) || /\d/.test(w) || idx.words.has(w) || idx.vocabSet.has(stem(w)) || SYNONYMS.has(stem(w))) return w;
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
  const idx = await getSearchIndex(opts.city);
  const now = new Date();
  const q = query.trim().slice(0, 120);
  const result = runSearchAnyTime(idx, q, opts, now);
  if (result.terms.length > 0 && result.stores.length < 3) {
    const corrected = correctQuery(idx, q);
    if (corrected && normalize(corrected) !== result.normalized) {
      if (result.stores.length === 0) {
        const retry = runSearchAnyTime(idx, corrected, opts, now);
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
    openLabel: string;
    paused: boolean;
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
  let r = runSearchAnyTime(idx, q, { limit: 6 }, new Date());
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
      openLabel: s.openLabel,
      paused: s.paused,
      sponsored: s.sponsored,
      promotionId: s.promotionId,
    })),
    products: r.products.slice(0, 4),
  };
}

/** Buscas populares (últimos 30 dias, com resultado) da cidade; sem cidade, as de todas juntas (admin) */
export async function popularSearches(limit = 8, city?: ServedCity): Promise<PopularSearch[]> {
  const indexes = await Promise.all((city ? [city] : SERVED_CITIES).map((c) => getSearchIndex(c)));
  return mergePopular(indexes.map((idx) => idx.popular)).slice(0, limit);
}

/** Hash do IP com o segredo do app: identifica o visitante sem guardar o IP (LGPD). */
export function visitorHash(ip: string) {
  return createHash("sha256")
    .update(`${process.env.AUTH_SECRET}|${ip}`)
    .digest("hex")
    .slice(0, 24);
}

/** Registra a busca em SearchLog (com limite por visitante). Nunca lança erro. */
export async function logSearch(
  query: string,
  resultsCount: number,
  { userId, ip, citySlug }: { userId?: string | null; ip?: string; /** cidade em que a busca foi feita (served-cities) */ citySlug?: string } = {},
) {
  const q = query.trim().slice(0, 120);
  if (!q) return;
  try {
    const normalized = normalize(q);
    // "aaaaaa", "asdfgh", termo colado enorme: não diz nada sobre o que a cidade procura
    if (!normalized || isNoiseSearch(normalized)) return;
    const visitor = ip ? visitorHash(ip) : null;
    if (visitor) {
      // no máx. 40 buscas registradas por visitante a cada 10 min, e o mesmo termo 1x por hora em cada cidade
      const [burst, same] = await Promise.all([
        rateLimit(`search:${visitor}`, 40, 10 * 60),
        rateLimit(`search:${visitor}:${citySlug ?? ""}:${normalized.slice(0, 60)}`, 1, 60 * 60),
      ]);
      if (!burst.ok || !same.ok) return;
    }
    const data: Prisma.SearchLogUncheckedCreateInput = {
      query: q,
      normalized,
      resultsCount,
      userId: userId ?? null,
      visitor,
      citySlug: citySlug ?? null,
    };
    await db.searchLog.create({ data });
  } catch (e) {
    console.error("logSearch", e);
  }
}
