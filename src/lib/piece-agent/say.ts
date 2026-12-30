import { keyText, type PieceRow } from "@/components/painel/pieces/list";
import { MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { sameVariant, type VariantKey } from "@/lib/variants";
import { cutPrice } from "./cut";
import { colorsOf, findPieces, hasHead, indexOf, isSize, readWord, type Index, type Piece, type Word } from "./say-find";
import { dropBuyer, FOR, forWho, LITTLE, NOISE } from "./say-people";
import { forAi, HIDDEN } from "./say-private";
import { isNum, marks, singularArticle, VERBS, type Item, type Mark } from "./say-verbs";
import { AGES, alike, isColor, isGarment, keyOf, LETTERS, single, SIZE_WORDS, smallOf, tokens, type NumTok, type Tok } from "./say-words";
import { MAX_MOVE_QTY, MAX_MOVES, type Doubt, type DraftMove, type Move, type Said } from "./types";

/* ==========================================================================
   Ajudante das peças: entende "vendi a blusa preta M" no aparelho, sem IA.
   Só fecha o que a frase disse; o que falta vira pergunta, e o que não dá
   para ler vira `unclear`. Puro.
   Desenho: docs/superpowers/specs/2026-12-30-ajudante-das-pecas-design.md
   ========================================================================== */

/** Por que uma parte da frase ficou de fora, para a tela explicar */
export type Left = { id: string | null; reason: "uncounted" | "uncountable" | "empty" | "same" | "howmany" | "size" | "whole" | "price" | "promo" | "value"; text: string };
/** estas não derrubam o resto da frase: a peça certa foi achada, só não há o que fazer com ela */
const PARTIAL = new Set<Left["reason"]>(["uncounted", "uncountable", "empty", "same"]);

type Out = { moves: Move[]; doubts: Doubt[] };
/** o que cada resposta vira, já calculado: `settle` não recebe a lista */
type Next = { then?: Record<string, Out> };
type Read = { said: Said; left: Left[] };
type Result = { out: Out; /** das várias, as que ficaram de fora */ also?: Left[] } | { left: Left } | { lost: true };

const LOST: Result = { lost: true };
const no = (id: string | null, reason: Left["reason"], text: string): Result => ({ left: { id, reason, text } });
const one = (move: Move): Result => ({ out: { moves: [move], doubts: [] } });
const idOf = (k: VariantKey) => JSON.stringify([k.s, k.c]);

/* ------------------------------ a peça e o que fazer ------------------------------ */

export type Want = { do: "sell" | "add"; sizes?: string[]; colors?: string[]; /** "all" = todas as que restam */ qty: number | "all" };

const unitsAt = (p: PieceRow, k: VariantKey) => p.v.find((v) => sameVariant(v, k))?.q ?? 0;
const gridOf = (p: PieceRow): VariantKey[] => (p.sizes.length ? p.sizes : [{ id: "" }]).flatMap((s) => (p.colors.length ? p.colors : [{ id: "" }]).map((c) => ({ s: s.id, c: c.id })));

/** Vender ou repor: fecha, pergunta o tamanho ou diz por que não dá */
export function unitsMove(p: PieceRow, w: Want): Result {
  if (p.kind === "none") return no(p.id, "uncountable", `${p.name} não conta unidades.`);
  if (p.kind === "ask") return no(p.id, "uncounted", `${p.name}: falta dizer quantas você tem.`);
  const all = w.qty === "all";
  const n = w.qty === "all" ? 0 : w.qty;
  if (!all && (n < 1 || n > MAX_MOVE_QTY)) return LOST;
  const move = (key: VariantKey | null, qty: number): Move => ({ do: w.do, id: p.id, key, qty });
  const empty = no(p.id, "empty", `${p.name} já está sem unidade.`);
  if (p.kind === "single") {
    const left = p.stock ?? 0;
    return !all ? one(move(null, n)) : left < 1 ? empty : left > MAX_MOVE_QTY ? LOST : one(move(null, left));
  }
  const said = gridOf(p).filter((k) => (!w.sizes?.length || w.sizes.includes(k.s)) && (!w.colors?.length || w.colors.includes(k.c)));
  if (!said.length) return no(p.id, "size", `${p.name} não tem esse tamanho.`);
  // disse tudo: quem confere a quantidade é o servidor, que sabe do pedido que acabou de entrar
  if (said.length === 1 && !all) return one(move(said[0], n));
  const have = w.do === "sell" ? said.filter((k) => unitsAt(p, k) > 0) : said;
  if (!have.length) return empty;
  if (all) {
    // "acabou a blusa M": as cores que restam naquele tamanho. Sem dizer o tamanho, pergunta qual acabou
    if (have.length > 1 && !w.sizes?.length) return ask(p, w.do, have, undefined);
    const moves = have.map((k) => move(k, unitsAt(p, k)));
    return moves.some((m) => m.do === "sell" && m.qty > MAX_MOVE_QTY) ? LOST : { out: { moves, doubts: [] } };
  }
  if (have.length === 1) return one(move(have[0], n));
  const fits = w.do === "sell" ? have.filter((k) => unitsAt(p, k) >= n) : have;
  if (!fits.length) return no(p.id, "howmany", `Diga o tamanho de cada ${p.name}.`);
  return ask(p, w.do, fits, n);
}
/** `qty` vazio = todas as que restam no tamanho escolhido */
function ask(p: PieceRow, act: "sell" | "add", keys: VariantKey[], qty: number | undefined): Result {
  const same = (of: "s" | "c") => (keys.every((k) => k[of] === keys[0][of]) ? { [of]: keys[0][of] } : {});
  const then = Object.fromEntries(keys.map((k) => [idOf(k), { moves: [{ do: act, id: p.id, key: k, qty: qty ?? unitsAt(p, k) } satisfies Move], doubts: [] }]));
  const doubt: Doubt & Next = { ask: "key", id: p.id, keys, move: { do: act, id: p.id, key: { ...same("s"), ...same("c") }, ...(qty ? { qty } : {}) }, then };
  return { out: { moves: [], doubts: [doubt] } };
}

/** "R$ 89,90" → 8990. "a partir de", por medida e sob orçamento não têm um preço só */
const plainPrice = (text: string): number | null => {
  const v = /^R\$\s*([\d.]+,\d{2})$/.exec(text)?.[1];
  return v ? parseMoney(v) : null;
};
/** O preço cheio e, se houver, a promoção, em centavos; null = não é um preço fechado */
function pricesOf(p: PieceRow): { full: number; promo: number | null } | null {
  const now = plainPrice(p.price);
  const old = p.old === null ? null : plainPrice(p.old);
  return now === null || (p.old !== null && old === null) ? null : { full: old ?? now, promo: old === null ? null : now };
}
const MIN_PRICE = 100;
export const okPrice = (cents: number) => Number.isInteger(cents) && cents >= MIN_PRICE && cents <= MAX_MONEY_CENTS;

/** `sure` = a frase disse reais ou centavos; false = é um número solto, e pode ser outra coisa */
export type PriceWant =
  | { do: "price"; price: number; way?: "raise" | "lower"; sure?: boolean }
  | { do: "promo"; promo: number; was?: number; sure?: boolean }
  /** "10 reais de desconto", "abaixa em 20 reais": a diferença */
  | { do: "by"; cents: number; way: "off" | "raise" | "lower" }
  | { do: "cut"; pct: number }
  | { do: "noPromo" }
  | { do: "show"; on: boolean };
/** número solto longe assim do preço de hoje não é preço: "bolsa ficou 2" são as que restam */
const FAR = { price: 0.3, promo: 0.1, over: 5 };
/** Preço, promoção e tirar da loja: valem para a peça inteira */
export function pieceMove(p: PieceRow, w: PriceWant): Result {
  const { id } = p;
  if (w.do === "show") {
    if (w.on && (p.stock ?? 1) <= 0) return no(id, "empty", `${p.name} está sem unidade. Diga quantas chegaram.`);
    return w.on === p.available ? no(id, "same", w.on ? `${p.name} já está na loja.` : `${p.name} já está fora da loja.`) : one({ do: "show", id, on: w.on });
  }
  if (w.do === "noPromo") return p.old === null ? no(id, "same", `${p.name} não está em promoção.`) : one({ do: "promo", id, promo: null });
  const now = pricesOf(p);
  if (!now) return no(id, "price", `${p.name} não tem um preço só. Abra a peça para mudar.`);
  const far = (cents: number, low: number) => (cents < now.full * low || cents > now.full * FAR.over ? no(id, "value", `Se ${cents / 100} é o preço, escreva ${cents / 100} reais.`) : null);
  if (w.do === "price") {
    const loose = okPrice(w.price) && w.sure === false ? far(w.price, FAR.price) : null;
    if (loose) return loose;
    const seen = now.promo ?? now.full;
    // "aumenta para 50" numa peça de 80: a frase e a peça não batem
    if (!okPrice(w.price) || (w.way === "raise" && w.price <= seen) || (w.way === "lower" && w.price >= now.full)) return LOST;
    if (now.promo !== null && w.way === "raise") {
      // o cliente paga a promoção: subir só o preço cheio não mudaria nada para ele
      if (w.price < now.full) return one({ do: "promo", id, promo: w.price });
      const end: Move = { do: "promo", id, promo: null };
      return w.price === now.full ? one(end) : { out: { moves: [{ do: "price", id, price: w.price }, end], doubts: [] } };
    }
    if (now.promo !== null && w.price > now.promo) return no(id, "promo", `${p.name} está em promoção por ${money(now.promo)}. Diga o preço da promoção ou tire a promoção antes.`);
    return w.price === now.full ? no(id, "same", `${p.name} já custa ${money(now.full)}.`) : one({ do: "price", id, price: w.price });
  }
  if (w.do === "by") {
    // já tem promoção: a diferença é de qual dos dois preços?
    if (now.promo !== null) return no(id, "promo", `${p.name} já está em promoção. Diga o preço novo.`);
    const to = now.full + (w.way === "raise" ? w.cents : -w.cents);
    if (w.cents < 1 || !okPrice(to) || to < now.full * FAR.promo) return no(id, "promo", `O preço de ${p.name} é ${money(now.full)}. Diga o preço novo.`);
    return one(w.way === "off" ? { do: "promo", id, promo: to } : { do: "price", id, price: to });
  }
  if (w.do === "cut") {
    const promo = cutPrice(now.full, w.pct);
    if (promo >= now.full) return no(id, "promo", `O preço de ${p.name} é baixo demais para o desconto.`);
    // o desconto novo não pode subir o que o cliente já paga
    return now.promo !== null && promo >= now.promo ? no(id, "promo", `${p.name} já está em promoção por ${money(now.promo)}, menos que isso.`) : one({ do: "promo", id, promo });
  }
  // "de 100 por 80": o preço de antes também foi dito
  const full = w.was ?? now.full;
  if (!okPrice(w.promo) || !okPrice(full)) return LOST;
  const loose = w.sure === false ? far(w.promo, FAR.promo) : null;
  if (loose) return loose;
  if (w.promo >= full) return no(id, "promo", `A promoção precisa ser menor que ${money(full)}.`);
  const promo: Move = { do: "promo", id, promo: w.promo };
  return full === now.full ? one(promo) : { out: { moves: [{ do: "price", id, price: full }, promo], doubts: [] } };
}

/* ------------------------------ o que a frase quer ------------------------------ */

type Act = "sell" | "all" | "add" | "back" | "price" | "raise" | "lower" | "promo" | "off" | "raiseBy" | "lowerBy" | "cut" | "noPromo" | "hide" | "show";
/** Um pedaço da frase entre vírgulas e "e" */
type Seg = { items: Item[]; verb: boolean };
type Group = { segs: Seg[]; marks: Set<Mark> };

const NOT_VERB = new Set<Mark>(["promo", "less", "ofPromo", "noPromo", "price", "off", "home", "paid", "no"]);
const STRONG = new Set<Mark>(["sell", "went", "add", "back", "gone"]);
const PREP = /^(por|pra|pro|para)$/;
const STARTS = /^(com|sem|de|para|pra|por|e)$/;

/** Os pedaços, e quais andam juntos: "vendi a saia 38 e a blusa P" é um grupo só */
function groupsOf(ix: Index, items: readonly Item[]): Group[] {
  const segs: Seg[] = [{ items: [], verb: false }];
  items.forEach((t, i) => {
    const cur = segs.at(-1)!;
    if (t.k === "sep") {
      const [a, b] = [items[i - 1], items[i + 1]];
      if (t.s !== "," && a?.k === "w" && b?.k === "w") {
        const main = ix.glued.get(`${keyOf(a.s)} ${keyOf(b.s)}`);
        // "conjunto saia e blusa" é uma peça: a frase disse o conjunto
        if (main && cur.items.some((x) => x.k === "w" && main.has(keyOf(x.s)))) return;
      }
      segs.push({ items: [], verb: false });
      return;
    }
    const verb = t.k === "mark" && !NOT_VERB.has(t.m);
    // "vendi a saia 38 chegou 2 blusa M": outro verbo, outro pedido
    if (verb && STRONG.has(t.m) && cur.items.some((x) => x.k === "mark" && STRONG.has(x.m)) && cur.items.some((x) => x.k === "n" || (x.k === "w" && !LITTLE.has(x.s)))) segs.push({ items: [t], verb: true });
    // "2 blusas pretas uma M e uma G": cada "uma" é um pedaço
    else if (t.k === "n" && t.one && !t.qty && items[i + 1] && !/^(sep|mark)$/.test(items[i + 1].k) && cur.items.some((x) => x.k === "w" && isGarment(x.s)) && !STARTS.test((items[i - 1] as { s?: string }).s ?? "")) segs.push({ items: [t], verb: false });
    else if (t.k === "w" && isGarment(t.s) && secondPiece(ix, cur)) segs.push({ items: [...tail(ix, cur), t], verb: false });
    else {
      cur.items.push(t);
      if (verb) cur.verb = true;
    }
  });
  const groups: Group[] = [];
  for (const s of segs) {
    if (!s.items.length) continue;
    const g = groups.at(-1);
    const said = s.items.flatMap((t) => (t.k === "mark" ? [t.m] : []));
    // sem verbo, "X por 50" já é um pedido inteiro
    const closed = g && s.verb && (g.segs.some((x) => x.verb) || g.segs.some((x) => valueAt(x.items, false).to !== undefined));
    if (g && !closed) {
      g.segs.push(s);
      said.forEach((m) => g.marks.add(m));
    } else groups.push({ segs: [s], marks: new Set(said) });
  }
  return groups;
}

/** Ditando pelo microfone não vem vírgula: "blusa preta M saia jeans 38". Já tem uma peça com o tamanho dela, então esta é outra */
function secondPiece(ix: Index, s: Seg): boolean {
  const noun = s.items.findIndex((t) => t.k === "w" && isGarment(t.s));
  const ofName = (t: Item, i: number) => t.k === "n" && i > 0 && s.items[i - 1].k === "w" && ix.numbers.has(`${keyOf((s.items[i - 1] as { s: string }).s)} ${t.n}`);
  const after = s.items.filter((t, i) => i > noun && !ofName(t, i)).filter((t) => t.k === "n" || (t.k === "w" && isSize(ix, t.s)));
  if (noun < 0 || !after.length) return false;
  const led = s.items.slice(0, noun).some((t) => t.k === "n");
  // "blusa M 2 saias": o 2 é da blusa ou das saias? Só se a blusa já tinha a quantidade dela
  return after.length === 1 || (after.length === 2 && isNum(after[1]) && (led || after[1].one));
}
/** A quantidade e o artigo que já são da próxima peça */
function tail(ix: Index, s: Seg): Item[] {
  let at = s.items.length;
  while (at > 0 && s.items[at - 1].k === "w" && LITTLE.has((s.items[at - 1] as { s: string }).s)) at--;
  const noun = s.items.findIndex((t) => t.k === "w" && isGarment(t.s));
  const sized = s.items.slice(noun + 1, at - 1).some((t) => t.k === "n" || (t.k === "w" && isSize(ix, t.s)));
  return s.items.splice(isNum(s.items[at - 1]) && sized ? at - 1 : at);
}

/** a palavra naquela posição; "#promo" = um aviso, "+" = mais */
const wordAt = (items: readonly Item[], i: number) => {
  const t = items[i];
  return t?.k === "w" ? t.s : t?.k === "mark" ? `#${t.m}` : t?.k === "sep" && t.s === "mais" ? "+" : "";
};
/** O número é a diferença, e não o preço: "20 reais de desconto", "desconto de 20", "20 a menos", "abaixa em 20" */
function isDiff(items: readonly Item[], i: number): boolean {
  const w = (at: number) => wordAt(items, at);
  if (w(i + 1) === "#less" || (/^(de|em)$/.test(w(i + 1)) && w(i + 2) === "#less")) return true;
  if (w(i + 1) === "+" && /^car[oa]s?$/.test(w(i + 2))) return true;
  if (w(i - 1) === "de" && w(i - 2) === "#less") return !(PREP.test(w(i + 1)) && isNum(items[i + 2]));
  return w(i - 1) === "em" && items.slice(0, i).some((t) => t.k === "mark" && /^(raise|lower|drop|down)$/.test(t.m));
}
/** Perto de "desconto" ou "promoção de", o número só é o preço final quando a frase diz "por", "para" ou "a" */
const unsaid = (items: readonly Item[], i: number): boolean => {
  const prev = wordAt(items, i - 1);
  if (prev === "de" && /^#(promo|ofPromo)$/.test(wordAt(items, i - 2))) return true;
  return items.some((t) => t.k === "mark" && t.m === "less") && !PREP.test(prev) && !/^(a|p|#cost|#price)$/.test(prev) && prev !== "de";
};

type Value = {
  /** posições que são valor, e não tamanho ou quantidade */
  used: Set<number>;
  to?: number;
  /** disse reais ou centavos */
  sure?: boolean;
  was?: number;
  pct?: number;
  /** a diferença, em centavos */
  by?: number;
  /** pode ser o preço ou o desconto */
  vague?: boolean;
  /** dinheiro solto no fim: na venda é o que o cliente pagou */
  paid?: boolean;
  /** "pra 2": não é o que o cliente pagou */
  who?: boolean;
  bad?: boolean;
};
/** `units` = vendeu ou chegou: "vendi 3 com desconto" fala de três peças. Acha o valor: "por 79,90", "de 100 por 80", "custa 100", "20%", "10 reais de desconto" */
function valueAt(items: readonly Item[], verb: boolean, units = false): Value {
  const v: Value = { used: new Set() };
  const word = (i: number) => wordAt(items, i);
  const has = (re: RegExp) => items.some((t) => t.k === "mark" && re.test(t.m));
  const priceWord = has(/^(price|promo)$/);
  const pricing = priceWord || has(/^(less|set|raise|lower|down)$/);
  const ends = (i: number) => items.slice(i + 1).every((t) => t.k === "mark" || (t.k === "w" && (LITTLE.has(t.s) || NOISE.has(t.s))));
  const values: { i: number; cents: number }[] = [];
  items.forEach((t, i) => {
    if (t.k === "%") {
      v.used.add(i);
      if (v.pct !== undefined || !(t.n >= 1 && t.n <= 90)) v.bad = true;
      else v.pct = t.n;
      return;
    }
    if (!isNum(t) || AGES.has(word(i + 1))) return;
    let j = i - 1;
    while (/^(so|apenas|agora|cada|uns|umas)$/.test(word(j))) j--;
    const prev = word(j);
    // "de 100 por 80", "de 100 para 80"
    if (prev === "de" && PREP.test(word(i + 1)) && isNum(items[i + 2])) {
      v.used.add(i);
      if (v.was !== undefined) v.bad = true;
      v.was = t.cents;
      return;
    }
    if (isDiff(items, i)) {
      v.used.add(i);
      if (!t.money || t.qty) v.vague = true;
      else if (v.by !== undefined) v.bad = true;
      else v.by = t.cents;
      return;
    }
    // "kit 3 meias com desconto": o 3 é do nome
    const counts = isGarment(word(i + 1));
    // "abaixa o preço 20 reais": o preço novo ou a diferença?
    const loose = t.money && (/^#(raise|lower|down|drop|take)$/.test(prev) || (has(/^(raise|lower|down|drop)$/) && !PREP.test(prev) && !/^(a|p|de|#cost)$/.test(prev)));
    if ((t.money || (!units && !counts && (priceWord || has(/^less$/)))) && !t.qty && (loose || unsaid(items, i))) {
      v.used.add(i);
      v.vague = true;
      return;
    }
    // "de 50 a 100 reais" é procurar por preço
    const range = prev === "a" && isNum(items[j - 1]) && word(j - 2) === "de" && !verb;
    const by =
      PREP.test(prev) || (prev === "p" && pricing && !has(/^down$/)) || /^#(cost|promo|price)$/.test(prev) ||
      (t.money && ((/^(a|em)$/.test(prev) && (verb || pricing) && !range) || (priceWord && prev !== "de"))) ||
      (prev === "de" && /^#(cost|price)$/.test(word(j - 1)));
    // "para 38" sem verbo é para quem veste 38
    if (by && (verb || priceWord || t.money || prev === "por" || (v.was !== undefined && PREP.test(prev)))) {
      v.used.add(i);
      values.push({ i, cents: t.cents });
      if (t.qty) v.bad = true;
      if (FOR.test(prev) && !t.money) v.who = true;
      v.sure = t.money;
    } else if (t.money) {
      v.used.add(i);
      // "bolsa de 100 reais" é a bolsa que custa 100
      if (!verb && (prev === "de" || range)) return;
      if (ends(i)) v.paid = true;
      else v.bad = true;
    }
  });
  if (values.length > 1 || (v.by !== undefined && (values.length || v.pct !== undefined))) v.bad = true;
  if (values.length) v.to = values[0].cents;
  return v;
}

/** Junta "79 e 90" num preço só, antes de o "e" separar */
function joinCents<T extends Item>(items: readonly T[]): (T | NumTok)[] {
  const out: (T | NumTok)[] = [];
  for (let i = 0; i < items.length; i++) {
    const [a, sep, b, after] = [items[i], items[i + 1], items[i + 2], items[i + 3]];
    const before = items[i - 1];
    const priced = (before?.k === "w" && /^(por|para|pra|a|de)$/.test(before.s)) || (before?.k === "mark" && /^(cost|promo|price)$/.test(before.m));
    if (priced && isNum(a) && a.int && sep?.k === "sep" && sep.s === "e" && isNum(b) && b.int && b.n >= 10 && b.n <= 99 && (!after || after.k === "sep" || (after.k === "w" && /^centavos?$/.test(after.s)))) {
      out.push({ ...a, n: a.n + b.n / 100, int: false, cents: a.n * 100 + b.n, money: true });
      i += after?.k === "w" ? 3 : 2;
    } else out.push(items[i]);
  }
  return out;
}

/** O que o grupo quer; null = não dá para saber */
function actOf(m: ReadonlySet<Mark>, v: { to: boolean; was: boolean; pct: boolean; by: boolean; /** disse tamanho, quantidade ou estoque */ units: boolean }): Act | null {
  const promo = m.has("promo") || m.has("ofPromo") || m.has("less");
  if (m.has("no") || m.has("other") || m.has("maybe")) return null;
  if (m.has("sell")) return "sell";
  if (m.has("went")) return m.has("ofPromo") && !v.to ? "noPromo" : (promo && !m.has("less")) || m.has("off") ? null : "sell";
  const taking = m.has("take") || m.has("end") || m.has("gone");
  if (m.has("noPromo")) return v.to || v.pct ? null : "noPromo";
  if (v.by) return taking || v.to || m.has("add") || m.has("back") || m.has("more") ? null : m.has("raise") ? (promo ? null : "raiseBy") : promo ? "off" : m.has("lower") || m.has("drop") || m.has("down") ? "lowerBy" : null;
  if (v.pct) return taking ? "noPromo" : m.has("raise") || m.has("add") || m.has("back") || v.to ? null : "cut";
  if (promo) return taking || m.has("back") ? (v.to ? null : "noPromo") : v.to ? "promo" : null;
  if (m.has("end")) return null;
  if (m.has("hide")) return m.has("home") || v.to ? null : "hide";
  if (m.has("show")) return v.to || m.has("off") ? null : "show";
  if (m.has("take") || m.has("gone")) return v.to ? null : m.has("off") ? "hide" : m.has("gone") ? "all" : null;
  if (m.has("add")) return v.to ? null : "add";
  // "mais 2 M", "põe mais 2 M na blusa"
  if (m.has("more")) return v.to ? null : "add";
  if (m.has("back")) return v.to ? null : m.has("home") ? "show" : "back";
  if (m.has("drop")) return v.to ? "lower" : m.has("price") ? null : "sell";
  if (m.has("down") && !v.to) return m.has("price") || !v.units ? null : "sell";
  if (m.has("put") && m.has("home")) return v.to ? null : "show";
  if (!v.to) return null;
  if (v.was && !m.has("set") && !m.has("raise") && !m.has("lower") && !m.has("down")) return "promo";
  if (m.has("raise")) return "raise";
  if (m.has("lower") || m.has("down")) return "lower";
  return "price";
}

/* ------------------------------ as palavras da peça ------------------------------ */

type Need = { words: Word[]; soft: Word[]; head: boolean };
function needOf(ix: Index, items: readonly Item[]): Need {
  const [words, soft]: [Word[], Word[]] = [[], []];
  for (const t of items) {
    if (t.k !== "w") continue;
    if (LITTLE.has(t.s) || isSize(ix, t.s)) continue;
    if (NOISE.has(t.s)) {
      if (ix.vocab.has(single(t.s))) soft.push(readWord(ix, t.s));
    } else words.push(readWord(ix, t.s));
  }
  return { words, soft, head: hasHead(ix, words) };
}

type Entry = { qty?: number; /** "a M", "uma" */ one: boolean; size?: string; colors: string[] };
type Reading = { entries: Entry[]; each: boolean; all: boolean; plural: boolean; /** disse um tamanho ou uma cor da grade */ part: boolean };

/** Lê tamanho, quantidade e cor olhando para a peça: 38 é tamanho na calça e quantidade no cinto. null = não dá para saber */
function readEntries(ix: Index, p: Piece, items: readonly Item[], need: Need, act: "sell" | "add" | "other"): Reading | Result {
  const noSize = (s: string) => no(p.row.id, "size", `${p.row.name} não tem o tamanho ${s.toUpperCase()}.`);
  const w = (i: number) => {
    const t = items[i];
    return t?.k === "w" ? t.s : "";
  };
  const seq = (i: number, n: number) => items.slice(i, i + n).map((t) => (t.k === "w" || t.k === "n" ? t.s : "?")).join(" ");
  /** o tamanho que começa em `i`; o nome mais comprido primeiro ("2 anos" antes de "2") */
  const sizeAt = (i: number): { id: string; n: number } | null => {
    for (let n = Math.min(4, items.length - i); n > 0; n--) {
      const id = p.sizes.get(seq(i, n));
      if (id && (n > 1 || items[i].k === "n" || isSize(ix, w(i)) || w(i) === "unico")) return { id, n };
    }
    return null;
  };
  const wordOf = (s: string) => need.words.find((x) => x.s === s);
  const numeric = [...p.sizes.keys()].map(Number).filter(Number.isFinite);
  /** número do mesmo jeito dos tamanhos da peça */
  const likeSize = (n: number) => numeric.length > 0 && n >= Math.min(...numeric) - 6 && n <= Math.max(...numeric) + 8 && (n > 20 || Math.min(...numeric) <= 20);
  const total = p.row.stock ?? 0;

  type Ev = { t: "q"; n: number; one: boolean; /** colada no tamanho ("2 M") */ tied: boolean } | { t: "s"; id: string; one: boolean; small: boolean } | { t: "c"; words: Word[] };
  const evs: Ev[] = [];
  let [noun, forced, each, all, plural, lastWord] = [false, false, false, false, false, -2];
  let named: string | null = null;
  let art = "";
  for (let i = 0; i < items.length; ) {
    const t = items[i];
    if (t.k === "mark" || t.k === "%" || t.k === "sep") {
      art = "";
      i++;
      continue;
    }
    const alone = singularArticle.test(art);
    if (t.k === "w") {
      const s = t.s;
      if (/^(tamanho|tam|numero|num|n)$/.test(s)) forced = true;
      else if (s === "cada") each = true;
      else if (/^(tudo|toda|todas|todos|todo)$/.test(s)) all = true;
      else if (LITTLE.has(s) && !p.sizes.has(s)) art = s;
      else if (LITTLE.has(s) && !(isSize(ix, s) && !/^(a|o|e)$/.test(s))) art = s;
      else {
        const size = sizeAt(i);
        if (size) {
          evs.push({ t: "s", id: size.id, one: alone, small: false });
          i += size.n;
          [art, forced] = ["", false];
          continue;
        }
        const said = wordOf(s);
        if (isSize(ix, s)) {
          if (!p.name.has(keyOf(s))) return noSize(s);
        } else if (said && SIZE_WORDS[s] && !said.keys.some((k) => p.name.has(k) || p.extra.has(k)) && p.sizes.has(SIZE_WORDS[s])) evs.push({ t: "s", id: p.sizes.get(SIZE_WORDS[s])!, one: alone, small: false });
        else if (said) {
          if (p.row.colors.length && !said.garment && colorsOf(p, [said]).length) {
            const last = evs.at(-1);
            if (last?.t === "c" && lastWord === i - 1) last.words.push(said);
            else evs.push({ t: "c", words: [said] });
            lastWord = i;
          }
          if (said.garment && single(s) !== s && !p.raw.has(s) && !/^(a|o|uma?)$/.test(art)) plural = true;
          noun = true;
          named = said.keys[0];
        }
        art = "";
        forced = false;
      }
      i++;
      continue;
    }
    /* ---- número ---- */
    // "kit 3 calcinhas", "calça 501": o número é do nome
    const inName = named !== null && p.words.some((x, j) => x.k === "n" && x.n === t.n && j > 0 && p.words[j - 1].k === "w" && keyOf((p.words[j - 1] as { s: string }).s) === named);
    if (inName) {
      i++;
      continue;
    }
    if (!t.int || t.money) return LOST;
    const size = t.qty ? null : sizeAt(i);
    if (!size && !t.qty && p.vague.has(t.s) && (noun || forced)) return no(p.row.id, "howmany", `${p.row.name}: diga o tamanho completo.`);
    const aged = AGES.has(w(i + 1));
    let j = i + 1;
    while (/^(do|da|de|dos|das|no|na|tamanho|tam|numero|num|n)$/.test(w(j)) && !p.sizes.has(w(j))) j++;
    const beforeSize = j < items.length && (items[j].k === "n" ? !(items[j] as NumTok).qty && !(items[j] as NumTok).one && sizeAt(j) !== null : isSize(ix, w(j)) && !LITTLE.has(w(j)));
    const asSize = () => {
      evs.push({ t: "s", id: size!.id, one: alone, small: t.n < 30 });
      i += size!.n + (aged && size!.n === 1 ? 1 : 0);
    };
    const asQty = () => {
      evs.push({ t: "q", n: t.n, one: t.one, tied: beforeSize });
      i++;
    };
    if (forced || aged) {
      if (!size) return noSize(t.s);
      asSize();
    } else if (size && size.n > 1) asSize();
    else if (t.qty || t.one) asQty();
    // "3 38 da saia"; "um 8", depois de "conjunto tamanho 6 e"
    else if (size && isNum(items[i - 1]) && evs.at(-1)?.t === "q" && (t.n >= 30 || (items[i - 1] as NumTok).one)) asSize();
    else if (size && t.n >= 30 && (alone || noun || beforeSize)) asSize();
    else if (size && alone) asSize();
    else if (beforeSize && !alone && !(size && noun && j === i + 1 && items[j].k === "n")) asQty();
    else if (size && noun) asSize();
    // "vendi 38 da calça": 38 calças é mais do que a loja tem
    else if (size && t.n >= 30) {
      if (act !== "sell" || t.n <= total) return no(p.row.id, "howmany", "Diga quantas e de qual tamanho.");
      asSize();
    } else if (likeSize(t.n) && (noun || alone || t.n >= 30)) return noSize(t.s);
    // "blusa preta M 2"
    else if (noun && (t.n > 20 || alone)) return LOST;
    // "cinto de 5", "cinto as 2": pode ser o preço ou a hora
    else if (noun && !t.qty && /^(de|as|em)$/.test(art)) return LOST;
    else asQty();
    [art, forced] = ["", false];
  }

  // "conjunto infantil 2 4": dois tamanhos ou dois do 4?
  if (evs.some((e, i) => e.t === "s" && e.small && evs[i + 1]?.t === "s")) return LOST;
  const order = evs.filter((e) => e.t !== "c");
  const sizeFirst = order[0]?.t === "s" && order.some((e) => e.t === "q");
  const entries: Entry[] = [];
  for (const e of order) {
    const cur = entries.at(-1);
    if (e.t === "s") {
      if (cur && cur.size === undefined) [cur.size, cur.one] = [e.id, cur.one || e.one];
      else entries.push({ size: e.id, one: e.one, colors: [] });
    } else if (sizeFirst) {
      if (!cur || cur.qty !== undefined) return LOST;
      cur.qty = e.n;
    } else entries.push({ qty: e.n, one: e.one, colors: [] });
  }
  if (!entries.length) entries.push({ one: false, colors: [] });
  // "3 blusas pretas P M G": uma de cada
  const [lead] = order;
  if (lead?.t === "q" && !lead.tied && entries.length === lead.n && entries.every((x, i) => (i ? x.qty === undefined : true) && x.size !== undefined)) entries.forEach((x) => (x.qty = 1));
  if (entries.length > 1 && entries.some((x) => (x.qty ?? 1) > 1) && entries.some((x) => x.qty === undefined && !x.one)) return no(p.row.id, "howmany", "Diga quantas de cada tamanho.");
  if (entries.length > 1 && entries.some((x) => x.size === undefined)) return LOST;

  const tones = evs.flatMap((e) => (e.t === "c" ? [e.words] : []));
  if (tones.length > 1 && tones.length === entries.length) entries.forEach((x, i) => (x.colors = colorsOf(p, tones[i])));
  else if (tones.length) {
    // o nome já diz a cor, e a peça só tem ela: não é uma escolha
    const ids = colorsOf(p, tones.flat());
    if (tones.length > 1 && ids.length > 1) return LOST;
    entries.forEach((x) => (x.colors = ids));
  }
  const part = (order.some((e) => e.t === "s") && p.row.sizes.length > 1) || (tones.length > 0 && p.row.colors.length > 1);
  return { entries, each, all, plural, part };
}

/* ------------------------------ fecha com uma peça ------------------------------ */

const isRead = (r: Reading | Result): r is Reading => "entries" in r;
const join = (list: readonly Result[]): Result => {
  const out: Out = { moves: [], doubts: [] };
  for (const r of list) {
    if (!("out" in r)) return r;
    out.moves.push(...r.out.moves);
    out.doubts.push(...r.out.doubts);
  }
  return { out };
};

/** "Kit 5 meias": quantas vêm num kit */
const kitOf = (p: Piece): number | null => {
  const n = p.words.find(isNum)?.n;
  return n !== undefined && n > 1 && p.words.some((t) => t.k === "w" && /^(kits?|packs?)$/.test(t.s)) ? n : null;
};
/** "vendi 5 meias" com só o "Kit 5 meias" na loja é um kit. Outro número: só a pessoa sabe */
function inKits(p: Piece, r: Reading, items: readonly Item[]): Result | null {
  const kit = kitOf(p);
  if (!kit || items.some((t) => t.k === "w" && /^(kits?|packs?)$/.test(t.s)) || !r.entries.some((e) => (e.qty ?? 1) > 1)) return null;
  if (r.entries.length > 1 || r.entries[0].qty !== kit) return no(p.row.id, "howmany", `${p.row.name}: diga quantos kits.`);
  r.entries[0].qty = 1;
  return null;
}

/** O pedido com esta peça */
function closeWith(ix: Index, p: Piece, seg: Ready, act: Act): Result {
  const units = act === "sell" || act === "all" || act === "add" || act === "back";
  const r = readEntries(ix, p, seg.items, seg.need, !units ? "other" : act === "add" || act === "back" ? "add" : "sell");
  if (!isRead(r)) return r;
  if (!units) {
    if (r.part) return no(p.row.id, "whole", act === "hide" || act === "show" ? "Isso vale para a peça inteira. Escreva sem o tamanho e a cor." : "O preço vale para a peça inteira. Escreva sem o tamanho e a cor.");
    if (r.entries.length > 1 || (r.entries[0].qty ?? 1) > 1 || r.each) return LOST;
    if (act === "hide" || act === "show") return pieceMove(p.row, { do: "show", on: act === "show" });
    if (act === "noPromo") return pieceMove(p.row, { do: "noPromo" });
    if (act === "cut") return seg.pct === undefined ? LOST : pieceMove(p.row, { do: "cut", pct: seg.pct });
    if (act === "off" || act === "raiseBy" || act === "lowerBy") return seg.by === undefined ? LOST : pieceMove(p.row, { do: "by", cents: seg.by, way: act === "off" ? act : act === "raiseBy" ? "raise" : "lower" });
    if (seg.to === undefined) return no(p.row.id, "value", "Diga o valor.");
    if (act === "promo") return pieceMove(p.row, { do: "promo", promo: seg.to, was: seg.was, sure: seg.sure });
    return pieceMove(p.row, { do: "price", price: seg.to, sure: seg.sure, ...(act === "price" ? {} : { way: act }) });
  }
  const kits = inKits(p, r, seg.items);
  if (kits) return kits;
  const way = act === "add" || act === "back" ? "add" : "sell";
  if (r.each) {
    // "2 de cada": uma mudança por tamanho, na cor dita
    const [e] = r.entries;
    if (r.entries.length > 1 || e.size !== undefined || !e.qty || p.row.kind !== "grid" || (p.row.colors.length > 1 && e.colors.length !== 1)) return LOST;
    return join(p.row.sizes.map((s) => unitsMove(p.row, { do: way, sizes: [s.id], colors: e.colors, qty: e.qty! })));
  }
  return join(
    r.entries.map((e): Result => {
      const base = { do: way, sizes: e.size === undefined ? [] : [e.size], colors: e.colors } as const;
      if (act === "all" || (act === "sell" && r.all && e.qty === undefined)) {
        if (e.qty !== undefined && !e.one) return LOST;
        // "vendi tudo da blusa preta": todos os tamanhos
        if (r.all && e.size === undefined && p.row.kind === "grid") {
          const sizes = p.row.sizes.filter((s) => p.row.v.some((v) => v.s === s.id && v.q > 0 && (!e.colors.length || e.colors.includes(v.c)))).map((s) => s.id);
          return sizes.length ? unitsMove(p.row, { ...base, sizes, qty: "all" }) : unitsMove(p.row, { ...base, qty: "all" });
        }
        return unitsMove(p.row, { ...base, qty: "all" });
      }
      if (r.all) return LOST;
      if (e.qty !== undefined) return unitsMove(p.row, { ...base, qty: e.qty });
      // sem número, uma só; "vendi blusas" ou "chegou blusa M" não diz quantas
      if (r.plural || (act === "add" && !e.one && !seg.one)) return no(p.row.id, "howmany", way === "add" ? "Diga quantas chegaram." : "Diga quantas foram.");
      return unitsMove(p.row, { ...base, qty: 1 });
    }),
  );
}

/** "as blusas", "nos vestidos", "todas as saias" */
const many = (s: Ready) => s.items.some((t, i) => t.k === "w" && /^(as|os|nas|nos|das|dos)$/.test(t.s) && s.items[i + 1]?.k === "w" && isGarment((s.items[i + 1] as { s: string }).s));
/** quantas opções a pergunta mostra */
const MAX_PICK = 6;
const hasUnits = (r: Result, p: PieceRow) =>
  "out" in r && (r.out.moves.every((m) => (m.do === "sell" ? (m.key ? unitsAt(p, m.key) : (p.stock ?? 0)) >= m.qty : true)));

function closePieces(ix: Index, pieces: readonly Piece[], seg: Ready, act: Act): Result {
  const all = pieces.map((p) => ({ p, r: closeWith(ix, p, seg, act) }));
  // "20% em todas as blusas", "tira os vestidos da loja": vale para cada uma
  if (all.length > 1 && !SEPARATE.test(act) && seg.need.head && !seg.need.words.some((w) => w.unsure) && many(seg)) {
    const skip = (r: Result) => "left" in r && (PARTIAL.has(r.left.reason) || /^(price|promo)$/.test(r.left.reason));
    const done = join(all.filter(({ r }) => !skip(r)).map(({ r }) => r));
    return "out" in done ? { ...done, also: all.flatMap(({ r }) => ("left" in r && skip(r) ? [r.left] : [])) } : done;
  }
  return pickFrom(all.map(({ p, r }) => ({ row: p.row, r })), act === "sell" || act === "all", seg.need.head && !seg.need.words.some((w) => w.unsure));
}

/** Uma peça só, e certa: fecha. Senão, pergunta qual, com as que têm a unidade primeiro */
function pickFrom(all: readonly { row: PieceRow; r: Result }[], selling: boolean, sure: boolean): Result {
  const good = all.flatMap(({ row, r }) => ("out" in r ? [{ id: row.id, out: r.out, now: !selling || hasUnits(r, row) }] : []));
  if (!good.length) return all[0]?.r ?? LOST;
  // uma parecida que não conta unidades, ou em que o preço não cabe, também podia ser a da frase
  const maybe = all.some(({ r }) => "left" in r && (PARTIAL.has(r.left.reason) || /^(price|promo|value)$/.test(r.left.reason)));
  if (good.length === 1 && !maybe && sure) return { out: good[0].out };
  const ids = [...good.filter((g) => g.now), ...good.filter((g) => !g.now)].slice(0, MAX_PICK);
  const m: DraftMove = ids[0].out.moves[0] ?? ids[0].out.doubts[0].move;
  const single = ids.every((g) => g.out.moves.length + g.out.doubts.length === 1);
  const draft: DraftMove = { ...m };
  delete draft.id;
  delete draft.key;
  const doubt: Doubt & Next = { ask: "piece", ids: ids.map((g) => g.id), move: single ? draft : { do: draft.do }, then: Object.fromEntries(ids.map((g) => [g.id, g.out])) };
  return { out: { moves: [], doubts: [doubt] } };
}

/* ------------------------------ um grupo ------------------------------ */

/** `one` = "chegou a blusa M": uma só */
type Ready = { items: Item[]; need: Need; one: boolean; to?: number; sure?: boolean; was?: number; pct?: number; by?: number };

const SEPARATE = /^(sell|all|add|back)$/;
function readGroup(ix: Index, g: Group): Result[] {
  const verb = g.segs.some((s) => s.verb);
  const moving = ["sell", "went", "add", "back", "gone"].some((m) => g.marks.has(m as Mark));
  const values = g.segs.map((s) => valueAt(s.items, verb, moving));
  const said = (k: "to" | "was" | "pct" | "by") => values.some((v) => v[k] !== undefined);
  // quantidade, tamanho ou "do estoque": "baixei 1 blusa M" é venda, e "baixei a bolsa" pode ser o preço
  const counted = g.segs.some((s, i) => s.items.some((t, j) => (isNum(t) && !values[i].used.has(j)) || (t.k === "w" && (isSize(ix, t.s) || t.s === "estoque"))));
  const act = actOf(g.marks, { to: said("to"), was: said("was"), pct: said("pct"), by: said("by"), units: counted });
  const has = (...m: Mark[]) => m.some((x) => g.marks.has(x));
  const stuck = has("no", "other", "maybe");
  if (!stuck && !moving && values.some((v) => v.vague)) return [no(null, "value", has("raise", "lower", "down", "drop") ? "Diga o preço novo." : "Diga o preço com o desconto.")];
  if (!act) {
    if (stuck || said("to") || said("pct") || said("by")) return [LOST];
    if (has("down") && !has("price")) return [no(null, "value", "Diga quantas saíram ou o preço novo.")];
    return has("promo", "less", "price", "raise", "lower", "cost") ? [no(null, "value", "Diga o valor.")] : [LOST];
  }
  const units = SEPARATE.test(act);
  // na venda, "por 50" e "120 reais" no fim são o que o cliente pagou: não mudam o preço da peça
  if (values.some((v) => (units ? v.who || (v.bad && v.to === undefined) : v.bad || v.paid))) return [LOST];
  if (act !== "sell" && (g.marks.has("paid") || (units && values.some((v) => v.to !== undefined || v.pct !== undefined || v.by !== undefined || v.paid)))) return [LOST];

  const segs: Ready[] = [];
  g.segs.forEach((s, i) => {
    const v = values[i];
    // o "por" sai junto com o valor
    const items = s.items.filter((t, j) => !v.used.has(j) && !(v.used.has(j + 1) && t.k === "w" && (PREP.test(t.s) || /^(a|de|em|p)$/.test(t.s))));
    const need = needOf(ix, items);
    const value = { to: v.to, sure: v.sure, was: v.was, pct: v.pct, by: v.by };
    const priced = v.to !== undefined || v.pct !== undefined || v.by !== undefined;
    const last = segs.at(-1);
    if (!need.words.length && !items.some((t) => t.k === "n" || (t.k === "w" && (isSize(ix, t.s) || /^(cada|todas?|todos?|tudo)$/.test(t.s))))) {
      // "vestido midi, por 79,90"
      if (last && last.to === undefined && last.pct === undefined && last.by === undefined) Object.assign(last, value);
      else if (priced) segs.push({ items, need, one: false, ...value });
      return;
    }
    // "20% na saia jeans", com o desconto antes da peça noutro pedaço
    if (last && !last.need.words.length && last.items.every((t) => t.k === "mark" || (t.k === "w" && LITTLE.has(t.s)))) {
      segs[segs.length - 1] = { ...last, ...Object.fromEntries(Object.entries(value).filter(([, x]) => x !== undefined)), items, need };
      return;
    }
    segs.push({ items, need, one: false, ...value });
  });
  if (!segs.length) return [LOST];
  const apart = units ? joinParts(ix, segs) : null;
  if (apart) return [apart];
  if (units) sizesApart(ix, segs);
  if (act === "cut") {
    const pct = segs.find((s) => s.pct !== undefined)?.pct;
    segs.forEach((s) => (s.pct ??= pct));
  }

  const found = segs.map((s) => (s.need.head || !neighbor(segs, s) ? findPieces(ix, s.need.words, s.need.soft) : null));
  return segs.map((s, i) => {
    s.one = s.items.some((t, j) => t.k === "w" && /^(a|o|essa|esse)$/.test(t.s) && items1(s.items, j));
    let pieces = found[i];
    if (!pieces) {
      // "3 P e 2 M do vestido", "a blusa preta M e a branca P": a peça está no pedaço vizinho
      const near = neighbor(segs, s)!;
      const plain = near.need.words.filter((w) => !w.keys.some(isColor));
      const mine = s.need.words;
      const from = found[segs.indexOf(near)] ?? [];
      pieces = mine.length ? findPieces(ix, [...plain, ...mine], s.need.soft) : from;
      if (!pieces.length) pieces = findPieces(ix, [...plain.filter((w) => w.garment), ...mine], s.need.soft);
      const words = [...plain, ...mine];
      return closePieces(ix, pieces, { ...s, need: { ...s.need, words: mine.length ? words : near.need.words, head: true }, items: mine.length ? s.items : [...s.items, ...colorItems(near)] }, act);
    }
    // só a cor, sem dizer a peça: podia ser qualquer uma
    return pieces.length && s.need.words.some((w) => !w.keys.some(isColor)) ? closePieces(ix, pieces, s, act) : LOST;
  });
}
/** "a" antes do nome, e não solto */
const items1 = (items: readonly Item[], j: number) => items[j + 1]?.k === "w" || items[j + 1]?.k === "n";
/** A cor dita no vizinho vale para o tamanho: "chegou 3 P e 2 M da blusa preta" */
const colorItems = (s: Ready): Item[] => s.items.filter((t) => t.k === "w" && s.need.words.some((w) => w.s === t.s && w.keys.some(isColor)));

/** De qual pedaço vem a peça: o de antes; no começo da frase, o de depois que diz "2 M do vestido" */
function neighbor(segs: readonly Ready[], s: Ready): Ready | null {
  const at = segs.indexOf(s);
  const before = segs.slice(0, at).findLast((x) => x.need.head);
  const after = segs.slice(at + 1).find((x) => x.need.head);
  const leads = after && after.items.findIndex((t) => t.k === "n" || (t.k === "w" && t.s.length <= 3 && !LITTLE.has(t.s))) >= 0 && ofPiece(after);
  // "vendi a saia 38, 2 P e 1 M do vestido": o de trás já tinha tamanho, então este é da próxima
  if (before && leads && ofPiece(before) === false && before.items.some((t) => t.k === "n") && s.items.some((t) => t.k === "n")) return after;
  return before ?? (leads ? after : null) ?? null;
}
/** "2 M do vestido": o tamanho vem antes do nome */
const ofPiece = (s: Ready): boolean => {
  const noun = s.items.findIndex((t) => t.k === "w" && s.need.words.some((w) => w.s === t.s && w.garment));
  return noun > 1 && s.items.slice(0, noun).some((t) => t.k === "n" || (t.k === "w" && !LITTLE.has(t.s)));
};

/**
 * Devolve por que não dá ("5 blusas, 2 P e 2 M"), ou null.
 * "blusa preta, 2 M e 1 G" e "2 blusas pretas, P e M": o primeiro pedaço só diz a peça, e os outros dizem o que foi. Com a
 * quantidade dita antes, a soma dos pedaços precisa bater: senão "2 blusas, uma preta e uma branca" venderia 4
 */
function joinParts(ix: Index, segs: Ready[]): Result | null {
  const each = no(null, "howmany", "Diga quantas de cada tamanho.");
  /** "a M", "a branca": já é uma, fora da conta */
  const own = (x: Ready) => count(x) !== undefined || x.items.some((t) => t.k === "w" && /^(a|o)$/.test(t.s));
  const sizeAt = (x: Ready, noun: number) => x.items.some((t, j) => (t.k === "w" && isSize(ix, t.s)) || (t.k === "n" && !t.qty && !t.one && ix.sizes.has(t.s) && j > noun));
  const sized = (x: Ready) => sizeAt(x, x.need.head ? nounAt(x) : -1);
  const tone = (x: Ready) => x.need.words.some((w) => w.keys.some(isColor));
  /** quantas este pedaço diz */
  const count = (x: Ready) => {
    const nums = x.items.filter(isNum);
    return nums.length > 1 || (nums.length === 1 && (nums[0].one || !ix.sizes.has(nums[0].s) || x.items.some((y) => y.k === "w" && isSize(ix, y.s)))) ? nums.find((t) => t.n < 30 || !ix.sizes.has(t.s))?.n : undefined;
  };
  for (let i = 0; i + 1 < segs.length; i++) {
    const s = segs[i];
    if (!s.need.head) continue;
    let to = i + 1;
    while (to < segs.length && !segs[to].need.head && (sized(segs[to]) || tone(segs[to]))) to++;
    const parts = segs.slice(i + 1, to);
    const nums = s.items.slice(0, Math.max(0, nounAt(s))).filter(isNum).filter((t) => !t.one);
    if (!parts.length || nums.length > 1) continue;
    const adds = nums.length === 1 && parts.reduce((n, x) => n + (count(x) ?? 1), 0) === nums[0].n;
    const apart = (tone(s) && parts.some(tone)) || (sized(s) && parts.some(sized));
    if (apart) {
      // "2 calças 38 e 40": uma de cada. "2 calças 38 e a 40" já diz as três
      if (!nums.length || nums[0].n < 2 || parts.every(own)) continue;
      const tied = s.items[s.items.indexOf(nums[0]) + 1];
      // "2 M da blusa e G": duas M ou uma de cada?
      if (parts.some(own) || nums[0].n !== parts.length + 1 || (tied?.k === "w" && isSize(ix, tied.s)) || (tied?.k === "n" && ix.sizes.has(tied.s))) return each;
      const uma: Item = { ...nums[0], n: 1, s: "1", one: true, qty: false };
      const noun = nounAt(s);
      const sizes = s.items.filter((t, j) => j > noun && ((t.k === "w" && isSize(ix, t.s)) || (t.k === "n" && ix.sizes.has(t.s))));
      s.items = s.items.map((t) => (t === nums[0] ? uma : t.k === "w" && isGarment(t.s) ? { k: "w", s: single(t.s) } : t));
      s.need = needOf(ix, s.items);
      // "2 regatas M preta e branca": a M vale para as duas
      for (const x of parts) x.items = [uma, ...(sized(x) ? [] : sizes), ...x.items];
      i += parts.length;
      continue;
    }
    const toned = parts.every((x) => !sized(x));
    if (toned && nums.length && !adds && !parts.some((x) => !own(x))) return each;
    if (toned ? !(adds || (!nums.length && !sized(s) && parts.every((x) => count(x) !== undefined))) : sized(s)) continue;
    if (nums.length && !adds) {
      if (parts.length > 1 || count(parts[0]) !== undefined) return each;
      parts[0].items.unshift(nums[0]);
    } else if (nums.length) for (const x of parts) if (count(x) === undefined) x.items.unshift({ ...nums[0], n: 1, s: "1", one: true });
    // "blusas" já foi contada: no pedaço ela é só o nome
    const named = s.items.filter((t, j) => t.k === "w" ? !LITTLE.has(t.s) : t.k === "n" && j > nounAt(s)).map((t): Item => (t.k === "w" && isGarment(t.s) ? { k: "w", s: single(t.s) } : t));
    for (const x of parts) {
      // "36 2" e "conjunto, 4 e 6": o tamanho em número vem depois do nome; "2 M", antes
      const [a, b] = x.items.filter(isNum);
      x.items = a && (b ? a.n >= 30 : count(x) === undefined) ? [...named, ...x.items] : [...x.items, ...named];
      x.need = needOf(ix, x.items);
    }
    segs.splice(i, 1);
    i += parts.length - 1;
  }
  return null;
}

/** "conjunto 4 e 6", "4 e 6 da camiseta": o segundo número também é tamanho, e não quantidade */
function sizesApart(ix: Index, segs: Ready[]) {
  const size = (t: Item | undefined): t is NumTok => isNum(t) && !t.qty && !t.one && ix.sizes.has(t.s);
  const letters = (x: Ready) => x.items.some((t) => t.k === "w" && (LETTERS.has(t.s) || /^(tamanho|tam)$/.test(t.s)));
  /** o pedaço só diz um número: "e 6", "e o 6" */
  const alone = (x: Ready) => !x.need.words.length && !letters(x) && x.items.filter(isNum).length === 1 && x.items.some(size);
  const force = (x: Ready) => void (x.items = x.items.flatMap((t) => (size(t) ? [{ k: "w", s: "tamanho" } as Item, t] : [t])));
  const was = segs.map(alone);
  /** termina num tamanho em número */
  const ends = (x: Ready) => size(x.items.findLast((t) => t.k === "n")) && !letters({ ...x, items: x.items.filter((t) => t.k !== "w" || LETTERS.has(t.s)) }) && (!x.need.head || x.items.findLastIndex((t) => t.k === "n") > nounAt(x));
  segs.forEach((x, i) => {
    if (!was[i]) return;
    if (i > 0) return ends(segs[i - 1]) ? force(x) : undefined;
    // o nome da peça só vem no último número
    const last = segs.findIndex((y, j) => j > i && !was[j]);
    const y = segs[last];
    if (!y?.need.head || letters(y)) return;
    const nums = y.items.filter(isNum);
    if (nums.length !== 1 || !size(nums[0]) || y.items.indexOf(nums[0]) > nounAt(y)) return;
    segs.slice(i, last + 1).forEach(force);
    was.fill(false);
  });
}
const nounAt = (s: Ready) => s.items.findIndex((t) => t.k === "w" && s.need.words.some((w) => w.s === t.s));

/* ------------------------------ a frase inteira ------------------------------ */

const SEARCH: Read = { said: { kind: "search" }, left: [] };
const MAX_TEXT = 300;
const ASKS = /^(quant[oa]s?|qnt[oa]?s?|qual|quais|cade|onde|sera|quem|quando|qnd)$/;
const EVENT = /^(sell|went|add|back|gone)$/;
/** "quem levou a bolsa", "ver se vendeu", "que dia chegou", "o que saiu": pergunta, mesmo sem o ponto */
function isAsking(toks: readonly Tok[]): boolean {
  const w = toks.map((t) => (t.k === "w" ? t.s : ""));
  if (/^(tem|como|oq|oque|vendas)$/.test(w[0] ?? "") || (w[0] === "o" && w[1] === "que") || w.some((x) => /^(quant|qnt)/.test(x)) || ASKS.test(w[0] ?? "")) return true;
  const at = w.findIndex((x) => EVENT.test(VERBS.get(x) ?? ""));
  return at > 0 && w.slice(0, at).some((x, i) => ASKS.test(x) || x === "se" || (x === "que" && /^(dia|horas?|mes|semana|pecas?|cor|tamanho)$/.test(w[i + 1] ?? "")));
}
const LIMIT = /^(ate|abaixo|acima|entre|maximo|minimo|menos|mais)$/;

/** É busca: sem verbo e sem valor. Quem pergunta ou filtra também só procura */
function onlySearch(ix: Index, text: string, toks: readonly Tok[], items: readonly Item[]): boolean {
  if (/\?/.test(text)) return true;
  if (isAsking(toks)) return true;
  // o nome de uma peça que parece um pedido: "Mochila volta às aulas"
  const name = ` ${normalize(text)}`;
  if (ix.names.some((n) => n.includes(name))) return true;
  if (items.some((t) => t.k === "mark" && !NOT_VERB.has(t.m))) return false;
  if (toks.some((t, i) => t.k === "w" && LIMIT.test(t.s) && toks.slice(i + 1, i + 4).some((x) => x.k === "n"))) return true;
  // "bolsa mais barata que 100 reais"
  if (items.some((t, i) => t.k === "mark" && t.m === "less" && /^(que|do)$/.test(wordAt(items, i + 1)))) return true;
  const v = valueAt(items, false);
  if (v.pct === undefined && !v.bad && !v.vague && !v.paid && v.by === undefined && v.to === undefined && v.was === undefined) return true;
  // "vestido 100% algodão"
  const at = items.findIndex((t) => t.k === "%");
  if (at < 0) return false;
  const next = items[at + 1];
  const off = items.some((t) => t.k === "mark" && /^(promo|less)$/.test(t.m)) || !next || (next.k === "w" && /^(na|no|nas|nos|da|do|em|de|off)$/.test(next.s));
  return !off && v.to === undefined;
}

let last: { text: string; list: readonly PieceRow[]; read: Read } | null = null;
function read(text: string, list: readonly PieceRow[]): Read {
  if (last && last.text === text && last.list === list) return last.read;
  const got = readNow(text, list);
  last = { text, list, read: got };
  return got;
}

function readNow(text: string, list: readonly PieceRow[]): Read {
  if (!text.trim() || !list.length) return SEARCH;
  const ix = indexOf(list);
  const toks = forWho(ix, tokens(text.slice(0, MAX_TEXT), ix.sizes));
  const all = joinCents(marks(toks, ix.sizes));
  if (!all.length || onlySearch(ix, text, toks, all)) return SEARCH;
  const items = dropBuyer(ix, all);
  const unclear = (left: Left[]): Read => ({ said: { kind: "unclear" }, left });
  if (text.length > MAX_TEXT) return unclear([]);
  const results = groupsOf(ix, items).flatMap((g) => readGroup(ix, g));
  const stop = results.flatMap((r) => ("left" in r ? [r.left] : []));
  const left = [...stop, ...results.flatMap((r) => ("out" in r ? (r.also ?? []) : []))].filter((l, i, list) => list.findIndex((x) => x.text === l.text) === i);
  if (results.some((r) => "lost" in r) || stop.some((l) => !PARTIAL.has(l.reason))) return unclear(left);
  const out = { moves: [] as Move[], doubts: [] as Doubt[] };
  for (const r of results)
    if ("out" in r) {
      out.moves.push(...r.out.moves);
      out.doubts.push(...r.out.doubts);
    }
  const said = finish(out);
  return said.kind === "moves" ? { said, left } : unclear(left);
}

/** Soma a mesma venda dita duas vezes e confere os limites */
export function finish({ moves, doubts }: Out): Said {
  const list: Move[] = [];
  for (const m of moves) {
    const same = m.do === "sell" || m.do === "add" ? list.findIndex((x) => x.do === m.do && x.id === m.id && JSON.stringify((x as typeof m).key) === JSON.stringify(m.key)) : -1;
    if (same < 0) list.push(m);
    else list[same] = { ...m, qty: (list[same] as { qty: number }).qty + (m as { qty: number }).qty } as Move;
  }
  const over = list.some((m) => (m.do === "sell" || m.do === "add") && (m.qty < 1 || m.qty > MAX_MOVE_QTY));
  const n = list.length + doubts.length;
  return !n || n > MAX_MOVES || over ? { kind: "unclear" } : { kind: "moves", moves: list, doubts };
}

/** O que a frase digitada na busca quer dizer. Roda a cada pausa da digitação */
export const readSay = (text: string, list: readonly PieceRow[]): Said => read(text, list).said;
/** Por que a frase, ou uma parte dela, ficou sem fazer. Vazio = nada a explicar */
export const whyNot = (text: string, list: readonly PieceRow[]): Left[] => read(text, list).left;

/* ------------------------------ a leitura da IA ------------------------------ */

const hasMark = (items: readonly Item[], re: RegExp) => items.some((t) => t.k === "mark" && re.test(t.m));
/**
 * Vale perguntar à IA: a frase parece um pedido, cita uma peça, e o que falta não é algo que só a pessoa sabe (quantas, qual
 * valor). Reservar, trocar e apagar o ajudante não faz: nem pergunta
 */
export const worthAsking = (text: string, list: readonly PieceRow[]): boolean =>
  readSay(text, list).kind === "unclear" && !whyNot(text, list).length && !hasMark(marks(tokens(text), indexOf(list).sizes), /^(no|other)$/) && forAi(text, list) !== null;

export const AI_ACTIONS = ["sell", "sell_all", "add", "price", "promo", "discount", "end_promo", "hide", "show"] as const;
/** a ação que mexe na peça inteira precisa estar escrita na frase */
const MUST_SAY: Partial<Record<(typeof AI_ACTIONS)[number], RegExp>> = {
  sell_all: /\b(acab|tudo|tod[oa]s?\b|zer[aoe]|esgot|ultim|rest)/,
  hide: /\b(tir|some|sumi|escond|ocult|paus|retir|remov|desativ|fora\b|par[ae]\b.*\bvend)/,
  show: /\b(volt|poe|ponh|coloc|bot[aoe]|mostr|ativ|reativ|de novo|aparec|loja|vitrine|site)/,
  end_promo: /\b(promo|descont|ofert|liquid|normal|cheio)/,
};
/**
 * O que a IA respondeu, conferido contra a lista (`pieces` = posição na lista, a partir de 1) e contra a frase: peça, ação,
 * quantidade, preço, desconto e tamanho só valem se a pessoa escreveu. Uma parte que não confere derruba tudo: meia frase
 * enganaria. `text` = a frase que foi para ela
 */
export function fromAi(raw: unknown, text: string, list: readonly PieceRow[]): Said {
  const unclear: Said = { kind: "unclear" };
  const { changes, understood } = (raw ?? {}) as { changes?: unknown; understood?: unknown };
  if (understood !== true || !Array.isArray(changes) || !changes.length || changes.length > MAX_MOVES) return unclear;
  const ix = indexOf(list);
  const toks = tokens(text, ix.sizes);
  // sem as parcelas, que não são quantidade nem preço
  const items = joinCents(marks(toks, ix.sizes));
  const nums = items.filter(isNum);
  const words = toks.flatMap((t) => (t.k === "w" ? [t.s] : []));
  const written = new Set([...words.flatMap((w) => [w, keyOf(w), SIZE_WORDS[w] ?? ""]), ...toks.flatMap((t) => (t.k === "n" ? [t.s] : []))]);
  // "3 blusas" lido como 1: o número da frase que ninguém usou derruba a leitura
  const units = changes.every((c) => /^(sell|add)$/.test(String((c as { action?: unknown } | null)?.action)));
  const qtys = changes.map((c) => (c as { qty?: unknown } | null)?.qty);
  const inName = (n: NumTok) => [...ix.numbers].some((x) => x.endsWith(` ${n.n}`));
  if (units && items.some((n, i) => isNum(n) && wordAt(items, i - 1) !== "por" && n.int && !n.money && n.n > 1 && n.n < 30 && !ix.sizes.has(n.s) && !inName(n) && !qtys.includes(n.n))) return unclear;
  // "3 calças 38 e 40" não são 3 de cada
  if (units && !words.includes("cada") && qtys.some((q) => typeof q === "number" && q > 1 && qtys.filter((x) => x === q).length > nums.filter((n) => n.n === q).length)) return unclear;
  const k: AiCheck = {
    ix, list, nums, written, text: normalize(text), many: changes.length > 1,
    marks: new Set(items.flatMap((t) => (t.k === "mark" ? [t.m] : []))),
    // "20 reais mais barata" não é o preço
    prices: items.flatMap((t, i) => (isNum(t) && !isDiff(items, i) && !unsaid(items, i) ? [{ ...t, told: PREP.test(wordAt(items, i - 1)) || /^(a|de|so|apenas|#cost|#price|#promo)$/.test(wordAt(items, i - 1)) }] : [])),
    said: new Set(words.filter((w) => !LITTLE.has(w) && !isSize(ix, w)).flatMap((w) => [...readWord(ix, w).keys, ...alike(w), smallOf(w)]).filter(Boolean)),
    pcts: toks.flatMap((t) => (t.k === "%" ? [t.n] : [])),
  };
  const out: Out = { moves: [], doubts: [] };
  for (const c of changes) {
    const r = aiChange(c, k);
    if (!r) return unclear;
    out.moves.push(...r.moves);
    out.doubts.push(...r.doubts);
  }
  return finish(out);
}
type AiCheck = {
  ix: Index;
  list: readonly PieceRow[];
  nums: NumTok[];
  /** os números que podem ser um preço; `told` = a frase disse "por", "para", "custa" */
  prices: (NumTok & { told: boolean })[];
  pcts: number[];
  written: ReadonlySet<string>;
  /** o que as palavras da frase querem dizer, para saber se ela cita a peça */
  said: ReadonlySet<string>;
  marks: ReadonlySet<Mark>;
  text: string;
  /** mais de uma mudança */
  many: boolean;
};
function aiChange(raw: unknown, k: AiCheck): Out | null {
  const c = (raw ?? {}) as Record<string, unknown>;
  const act = AI_ACTIONS.find((a) => a === c.action);
  const ids = Array.isArray(c.pieces) ? [...new Set(c.pieces)] : [];
  if (!act || !ids.length || ids.length > MAX_PICK || !ids.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= k.list.length)) return null;
  if (MUST_SAY[act] && !MUST_SAY[act].test(k.text)) return null;
  const has = (...m: Mark[]) => m.some((x) => k.marks.has(x));
  // "vendi" não é chegou, e "chegou" não é vendi
  if (act === "add" ? has("sell") && !has("add", "back", "more") : (act === "sell" || act === "sell_all") && has("add", "back") && !has("sell", "went", "gone", "drop", "down")) return null;
  const rows = ids.map((n) => k.list[(n as number) - 1]);
  const cited = (row: PieceRow) => {
    const p = k.ix.byId.get(row.id)!;
    return [...p.name, ...p.extra, ...p.colors.flatMap((x) => x.keys)].some((x) => k.said.has(x));
  };
  // no meio de outras, a peça que a frase não citou passaria sem ninguém ver; sozinha, vira pergunta
  if (k.many && !rows.every(cited)) return null;
  const sure = rows.every(cited) && !k.text.includes(HIDDEN);
  const said = (v: unknown) => (typeof v === "string" ? normalize(v) : "");
  const [size, color] = [said(c.size), said(c.color)];
  const close = (row: PieceRow): Result => {
    const p = k.ix.byId.get(row.id)!;
    const sizeId = size ? p.sizes.get(size) : undefined;
    const colorId = color ? row.colors.find((x) => normalize(x.name) === color)?.id : undefined;
    if ((size && !sizeId) || (color && !colorId)) return LOST;
    // tamanho ou cor que a frase não disse é palpite: pergunta
    const sizes = sizeId && size.split(" ").some((w) => k.written.has(w)) ? [sizeId] : [];
    const colors = colorId && color.split(" ").some((w) => k.written.has(w) || k.written.has(keyOf(w))) ? [colorId] : [];
    if (act === "sell" || act === "add") {
      const qty = c.qty;
      if (typeof qty !== "number" || !(qty === 1 || k.nums.some((n) => n.int && !n.money && n.n === qty))) return LOST;
      return unitsMove(row, { do: act, sizes, colors, qty });
    }
    if (act === "sell_all") return unitsMove(row, { do: "sell", sizes, colors, qty: "all" });
    if ((size && row.sizes.length > 1) || (color && row.colors.length > 1)) return LOST;
    if (act === "hide" || act === "show") return pieceMove(row, { do: "show", on: act === "show" });
    if (act === "end_promo") return pieceMove(row, { do: "noPromo" });
    if (act === "discount") return k.pcts.some((n) => n === c.percent && n >= 1 && n <= 90) ? pieceMove(row, { do: "cut", pct: c.percent as number }) : LOST;
    const cents = typeof c.price === "string" && c.price.trim() ? parseMoney(c.price) : Number.NaN;
    const from = k.prices.filter((n) => n.cents === cents);
    if (!from.length) return LOST;
    // "tira 20 reais da bolsinha": sem dizer "por", um valor tão baixo deve ser a diferença
    if (!from.some((n) => n.told) && cents < (pricesOf(row)?.full ?? 0) / 2) return LOST;
    return pieceMove(row, { ...(act === "promo" ? { do: "promo", promo: cents } : { do: "price", price: cents }), sure: from.some((n) => n.money) });
  };
  const r = pickFrom(rows.map((row) => ({ row, r: close(row) })), act === "sell" || act === "sell_all", sure);
  return "out" in r ? r.out : null;
}

/* ------------------------------ a resposta da dúvida ------------------------------ */

export type Pick = string | VariantKey | { id: string } | { key: VariantKey };
/** Resolve uma dúvida. Escolheu a peça, ainda pode faltar o tamanho */
export function settle(said: Said, index: number, pick: Pick): Said {
  if (said.kind !== "moves") return said;
  const d = said.doubts[index] as (Doubt & Next) | undefined;
  if (!d) return said;
  const id = typeof pick === "string" ? pick : "id" in pick ? pick.id : null;
  const key = typeof pick === "string" ? null : "key" in pick ? pick.key : "s" in pick ? pick : null;
  const name = d.ask === "piece" ? (id !== null && d.ids.includes(id) ? id : null) : key && d.keys.some((k) => sameVariant(k, key)) ? idOf(key) : null;
  const out = name !== null && d.then && Object.hasOwn(d.then, name) ? d.then[name] : null;
  if (!out) return said;
  return { kind: "moves", moves: [...said.moves, ...out.moves], doubts: [...said.doubts.slice(0, index), ...out.doubts, ...said.doubts.slice(index + 1)] };
}

/** A mudança em palavras: o que se faz e com o quê */
export function moveText(m: Move, p: PieceRow): { title: string; detail: string } {
  if (m.do === "sell" || m.do === "add") {
    const key = m.key ? (p.sizes.length || p.colors.length ? keyText(p, m.key) : "") : "";
    return { title: m.do === "sell" ? (m.qty > 1 ? `Vendi ${m.qty}` : "Vendi") : m.qty > 1 ? `Chegaram ${m.qty}` : "Chegou 1", detail: [p.name, key].filter(Boolean).join(", ") };
  }
  if (m.do === "show") return { title: m.on ? "Volta para a loja" : "Sai da loja", detail: p.name };
  const full = p.old ?? p.price;
  if (m.do === "price") return { title: "Preço novo", detail: `${p.name}, ${full} → ${money(m.price)}` };
  return m.promo === null ? { title: "Sai da promoção", detail: `${p.name}, ${p.price} → ${full}` } : { title: "Promoção", detail: `${p.name}, ${full} → ${money(m.promo)}` };
}
