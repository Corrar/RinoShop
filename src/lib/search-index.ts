import { db } from "./db";
import { Prisma } from "@prisma/client";
import { NOISE_SEARCH_SQL } from "./search-noise";
import { pickPopular } from "./search-popular";
import { productsOutsidePlan } from "./billing";
import { currentCity, listingStoreWhere } from "./city";
import { brokenCombos } from "./combo-server";
import { flavorTerms, listPrice, packTerms, type PriceExtra } from "./list-price";
import { sold } from "./fashion-list";
import { variantTerms } from "./fashion-view";
import { isFashion } from "./variants";
import { loadVariants } from "./variants-server";
import { DEFAULT_CITY, type ServedCity } from "./served-cities";
import { normalize, splitTags } from "./utils";
import { onPublicCacheClear } from "./public-cache";
import { cleanKind, KIND_EMOJI, KIND_LABEL, VEHICLE_MAX_ITEMS, vehicleImages, vehicleSearchHints, vehicleSearchTags, vehicleTitle, yearText } from "./vehicles";
import { activeCouponWhere, couponHasUses, storeCardSelect, type CategoryLite, type StoreCardRow } from "./queries/public";
import { STOPWORDS, stem, tokenize, RAW_SYNONYMS } from "./search-text";

/* Índice da busca em memória: lojas, produtos e categorias, refeito a cada minuto ou quando algo muda */

export type Field = { w: number; label: FieldLabel; tokens: string[] };
export type FieldLabel = "name" | "tags" | "category" | "keywords" | "product" | "productMeta" | "tagline" | "coupon" | "hood" | "desc";

export const W: Record<FieldLabel, number> = {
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

export type ProductDoc = PriceExtra & {
  id: string;
  name: string;
  section: string;
  price: number;
  promoPrice: number | null;
  /** FIXED | FROM | QUOTE; veículo sem preço: ASK ("A combinar") */
  priceType: string;
  /** veículo de garagem: abre a ficha dele, não o cardápio */
  vehicle?: true;
  imageUrl?: string | null;
  emoji?: string;
  /** remédio de receita: ajuda a achar a loja, mas não aparece como item na busca */
  rx: boolean;
  fields: Field[];
};

export type StoreDoc = {
  row: StoreCardRow;
  categoryId: string;
  extraCategoryId: string | null;
  tags: string[];
  tagTokens: string[][];
  nameNorm: string;
  tagsNorm: string;
  hasPromo: boolean;
  fields: Field[];
  /** o ramo da loja: nome, tags, "Outro" do cadastro, garagem e palavras-chave da categoria, menos as de MIXED_CATEGORIES */
  kind: Set<string>;
  products: ProductDoc[];
};

export type CategoryDoc = CategoryLite & { id: string; count: number; fields: Field[] };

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
export function fieldTokens(text: string | string[]): string[] {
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

export const mkField = (label: FieldLabel, text: string | string[], w = W[label]): Field => ({
  w,
  label,
  tokens: fieldTokens(text),
});

export function collectWords(text: string, words: Map<string, number>, display: Map<string, string>) {
  for (const raw of text.split(/[\s,;/()+\-–—.!?:]+/)) {
    const lower = raw.toLowerCase().trim();
    if (lower.length < 3 || /\d/.test(lower)) continue;
    const n = normalize(lower);
    if (!n || n.includes(" ") || STOPWORDS.has(n)) continue;
    words.set(n, (words.get(n) ?? 0) + 1);
    if (!display.has(n) || (display.get(n) === n && lower !== n)) display.set(n, lower);
  }
}

/** garagem: também é achada por estas palavras, mesmo sem veículo cadastrado */
const GARAGE_KEYWORDS = ["garagem de carros", "revenda", "concessionária", "seminovos", "veículos", "carros usados"];

/** Categorias que juntam ramos sem relação: "chaveiro" é palavra-chave de Serviços, mas a loja pode ser um engenheiro */
const MIXED_CATEGORIES = new Set(["servicos", "outros"]);

/** produtos por loja que entram no índice em memória */
export const MAX_INDEXED_PRODUCTS = 600;

export async function buildIndex(city: ServedCity): Promise<SearchIndex> {
  const now = new Date();
  // um índice por cidade: a busca só acha lojas da cidade que o cliente está vendo
  const visible = await listingStoreWhere(city);
  const [rows, categories, promos, popular, hiddenTerms] = await Promise.all([
    db.store.findMany({
      where: visible,
      select: {
        ...storeCardSelect(now),
        categoryId: true,
        description: true,
        tags: true,
        category: { select: { slug: true, name: true, color: true, icon: true, keywords: true } },
        extraCategoryId: true,
        extraCategory: { select: { slug: true, name: true, keywords: true } },
        categoryOther: true,
        offersServices: true,
        products: {
          where: { available: true },
          select: { id: true, name: true, section: true, tags: true, description: true, price: true, promoPrice: true, priceType: true, options: true, measure: true, build: true, course: true, requiresPrescription: true, comboItems: true, imageUrl: true, stock: true },
          orderBy: { sortOrder: "asc" },
          // teto por loja: o índice fica pequeno mesmo com catálogo enorme (mercado, farmácia)
          take: MAX_INDEXED_PRODUCTS,
        },
        vehicles: {
          where: { status: { not: "SOLD" }, store: { sellsVehicles: true } },
          select: { id: true, kind: true, brand: true, model: true, version: true, yearMade: true, yearModel: true, km: true, price: true, fuel: true, gearbox: true, color: true, acceptsTrade: true, images: true },
          orderBy: { createdAt: "desc" },
          take: VEHICLE_MAX_ITEMS,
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
        _count: { select: { stores: { where: visible }, extraStores: { where: visible } } },
      },
      orderBy: { sortOrder: "asc" },
    }),
    db.promotion.findMany({
      where: {
        status: "ACTIVE",
        startsAt: { lte: now },
        endsAt: { gte: now },
        adProduct: { type: "SEARCH_TOP" },
        store: visible,
      },
      select: { id: true, storeId: true },
      orderBy: { startsAt: "asc" },
    }),
    // conta VISITANTES distintos por termo (uma pessoa repetindo a busca não sobe o termo), só do que foi
    // buscado nesta cidade; busca antiga, sem cidade gravada, é da primeira
    db.$queryRaw<{ normalized: string; people: bigint }[]>`
      SELECT "normalized", COUNT(DISTINCT COALESCE("visitor", "userId", "id")) AS people
      FROM "SearchLog"
      WHERE COALESCE("citySlug", ${DEFAULT_CITY.slug}) = ${city.slug} AND "createdAt" >= ${new Date(now.getTime() - 30 * 86_400_000)} AND "resultsCount" > 0 AND length("normalized") BETWEEN 2 AND 40 AND NOT ${Prisma.raw(NOISE_SEARCH_SQL)}
      GROUP BY "normalized"
      HAVING COUNT(DISTINCT COALESCE("visitor", "userId", "id")) >= ${MIN_POPULAR_PEOPLE}
      ORDER BY people DESC
      LIMIT 80`,
    // termos que o admin tirou das populares
    db.hiddenSearchTerm.findMany({ select: { normalized: true } }),
  ]);

  // combo com item em falta não aparece como item (igual a um produto esgotado)
  const clothes = new Set(rows.filter(isFashion).map((s) => s.id));
  const [broken, outside, variants] = await Promise.all([
    brokenCombos(rows.flatMap((s) => s.products.map((p) => ({ id: p.id, options: p.options, comboItems: p.comboItems, store: s })))),
    productsOutsidePlan(rows.map((s) => s.id)),
    loadVariants(rows.flatMap((s) => (clothes.has(s.id) ? s.products.map((p) => p.id) : []))),
  ]);

  const words = new Map<string, number>();
  const display = new Map<string, string>();
  const vocabSet = new Set<string>();
  const addVocab = (fields: Field[]) => fields.forEach((f) => f.tokens.forEach((t) => vocabSet.add(t)));

  const stores: StoreDoc[] = rows.map((full) => {
    // separa os campos de card (StoreCardRow) dos campos usados só na indexação
    const { products: allProducts, vehicles: rawVehicles, coupons: rawCoupons, description, tags: rawTags, categoryId, extraCategoryId, categoryOther, ...cardRow } = full;
    // roupa: a peça vendida some, e o tamanho e a cor que têm unidade acham a peça ("vestido azul")
    const fashion = clothes.has(full.id);
    const rawProducts = allProducts.filter((p) => !broken.has(p.id) && !outside.has(p.id) && !(fashion && sold({ ...p, available: true })));
    const extraCategory = full.extraCategory;
    const r = { ...full, products: rawProducts, coupons: rawCoupons, description, tags: rawTags };
    const tags = splitTags(r.tags);
    // segunda categoria e o "Outro" do cadastro também encontram a loja
    const keywords = [...splitTags(r.category.keywords), ...splitTags(extraCategory?.keywords ?? ""), ...(categoryOther ? [categoryOther] : []), ...(cardRow.sellsVehicles ? GARAGE_KEYWORDS : [])];
    const coupons = r.coupons.filter(couponHasUses);
    const soldBy = new Set<string>();
    const products: ProductDoc[] = r.products.map((p) => {
      const flavors = flavorTerms(p.options);
      const packs = packTerms(p.options, p.measure);
      const fields = [
        mkField("name", p.name),
        // o sabor escolhido na ficha acha o item como uma tag: "bolo de ninho"
        mkField("tags", [...splitTags(p.tags), ...flavors]),
        mkField("productMeta", p.section, 4),
        mkField("desc", p.description, 1.2),
        ...(packs.length ? [mkField("productMeta", packs, 4)] : []),
        ...(fashion ? [mkField("tags", variantTerms({ ...p, available: true, variants: variants.get(p.id) }))] : []),
      ];
      packs.forEach((t) => soldBy.add(t));
      addVocab(fields);
      collectWords([p.name, p.section, p.tags, ...flavors].join(" "), words, display);
      return { id: p.id, name: p.name, section: p.section, ...listPrice(p), rx: p.requiresPrescription, imageUrl: p.imageUrl, fields };
    });
    for (const v of rawVehicles) {
      const name = vehicleTitle(v);
      const fields = [
        mkField("name", name),
        mkField("tags", vehicleSearchTags(v)),
        mkField("desc", [yearText(v), v.color], 1.2),
        // peso que conta como palavra achada, mas nunca traz o veículo sozinho (rótulo "desc")
        mkField("desc", vehicleSearchHints(v), 3),
      ];
      addVocab(fields);
      collectWords(name, words, display);
      products.push({
        id: v.id,
        name,
        section: KIND_LABEL[cleanKind(v.kind)],
        price: v.price ?? 0,
        promoPrice: null,
        priceType: v.price == null ? "ASK" : "FIXED",
        rx: false,
        vehicle: true,
        imageUrl: vehicleImages(v.images)[0] ?? null,
        emoji: KIND_EMOJI[cleanKind(v.kind)],
        fields,
      });
    }
    const fields: Field[] = [
      mkField("name", r.name),
      mkField("tags", tags),
      mkField("category", [r.category.name, ...(extraCategory ? [extraCategory.name] : [])]),
      mkField("keywords", keywords),
      { w: W.product, label: "product", tokens: [...new Set(products.flatMap((p) => p.fields[0].tokens))] },
      {
        w: W.productMeta,
        label: "productMeta",
        tokens: [...new Set(products.flatMap((p) => [...p.fields[1].tokens, ...p.fields[2].tokens]))],
      },
      // "cento de brigadeiro"; peso baixo para "centro" (o bairro) não achar quem vende por cento
      mkField("productMeta", [...soldBy], 2),
      mkField("tagline", r.tagline),
      mkField("coupon", coupons.map((c) => c.title)),
      mkField("hood", r.neighborhood),
      mkField("desc", r.description),
    ];
    addVocab(fields);
    collectWords(`${r.name} ${r.tags} ${r.category.name} ${r.category.keywords} ${extraCategory?.name ?? ""} ${categoryOther ?? ""} ${r.tagline} ${r.neighborhood}`, words, display);
    collectWords(r.description, words, display);
    return {
      row: { ...cardRow, extraCategory: extraCategory ? { slug: extraCategory.slug } : null, category: { slug: r.category.slug, name: r.category.name, color: r.category.color, icon: r.category.icon } },
      categoryId,
      extraCategoryId,
      tags,
      tagTokens: tags.map((t) => fieldTokens(t)),
      nameNorm: normalize(r.name),
      tagsNorm: normalize(tags.join(" | ")),
      hasPromo: products.some((p) => !p.rx && p.promoPrice != null && p.promoPrice < p.price),
      fields,
      kind: new Set(
        fieldTokens([
          r.name,
          ...tags,
          ...(categoryOther ? [categoryOther] : []),
          ...(cardRow.sellsVehicles ? GARAGE_KEYWORDS : []),
          ...[r.category, extraCategory].flatMap((c) => (c && !MIXED_CATEGORIES.has(c.slug) ? splitTags(c.keywords) : [])),
        ]),
      ),
      products,
    };
  });

  const cats: CategoryDoc[] = categories.map((c) => {
    const fields = [mkField("name", c.name), mkField("keywords", splitTags(c.keywords), 7)];
    addVocab(fields);
    collectWords(`${c.name} ${c.keywords}`, words, display);
    return { id: c.id, slug: c.slug, name: c.name, color: c.color, icon: c.icon, count: c._count.stores + c._count.extraStores, fields };
  });

  for (const k of Object.keys(RAW_SYNONYMS)) if (!words.has(k)) words.set(k, 1);

  // sem as categorias vazias ("dentista" em alta onde não há dentista abriria uma busca sem nada) e sem remédio
  // com receita, que não vira vitrine (Anvisa)
  const soldHere = new Set(
    stores
      .flatMap((s) => [
        ...s.fields.filter((f) => f.label !== "product" && f.label !== "productMeta"),
        ...s.products.filter((p) => !p.rx).flatMap((p) => p.fields.slice(0, 3)),
      ])
      .flatMap((f) => f.tokens),
  );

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
    // aparece para todo mundo: só termo inteiro do que as lojas da cidade têm hoje, sem ofensa nem termo escondido
    popular: pickPopular(popular, soldHere, new Set(hiddenTerms.map((h) => h.normalized)), MIN_POPULAR_PEOPLE).map((p) => ({
      ...p,
      query: prettify(p.normalized, display),
    })),
  };
}

/** "acai" → "açaí" usando as formas acentuadas vistas no índice */
export function prettify(normalized: string, display: Map<string, string>) {
  return normalized
    .split(" ")
    .map((w) => display.get(w) ?? w)
    .join(" ");
}

/* --------------------------- cache com TTL curto -------------------------- */

export const TTL_MS = 60_000;
export type CacheSlot = { at: number; promise: Promise<SearchIndex>; last?: SearchIndex };
export const G = globalThis as unknown as { __rsSearchIndexes?: Map<string, CacheSlot> };
const slots = () => (G.__rsSearchIndexes ??= new Map());

/** Índice em memória (60 s) da cidade. Expirado: devolve o anterior e reconstrói em segundo plano. */
export async function getSearchIndex(city?: ServedCity): Promise<SearchIndex> {
  const c = city ?? (await currentCity());
  const map = slots();
  const slot = map.get(c.slug);
  if (slot && slot.at !== INVALIDATED && Date.now() - slot.at < TTL_MS) return slot.promise;
  // loja editada/suspensa agora: espera o índice novo em vez de mostrar o antigo uma última vez
  const forced = slot?.at === INVALIDATED;
  const promise = buildIndex(c);
  const next: CacheSlot = { at: Date.now(), promise, last: slot?.last };
  map.set(c.slug, next);
  promise.then(
    (idx) => {
      next.last = idx;
    },
    (err) => {
      console.error("search index", err);
      if (map.get(c.slug) !== next) return;
      if (slot?.last) map.set(c.slug, { at: Date.now() - TTL_MS + 5_000, promise: Promise.resolve(slot.last), last: slot.last });
      else map.delete(c.slug);
    },
  );
  if (slot?.last && !forced) return slot.last;
  return promise;
}

/** Força reconstrução na próxima busca (ex.: após editar uma loja) */
const INVALIDATED = -1;
export function invalidateSearchIndex() {
  for (const slot of slots().values()) slot.at = INVALIDATED;
}
// toda alteração do painel/admin (revalidatePath) refaz o índice na próxima busca
onPublicCacheClear(invalidateSearchIndex);

/* ------------------------------------------------------------------------ */
/* Consulta                                                                  */
/* ------------------------------------------------------------------------ */

/** Pessoas (aparelhos/contas) diferentes que precisam ter buscado o termo para ele virar "popular" */
export const MIN_POPULAR_PEOPLE = Number(process.env.MIN_POPULAR_PEOPLE ?? 3);
