import { DEAL_ITEMS_MAX, DEAL_TEXT_MAX, DEAL_TITLE_MAX, readTiers, realDay, type DealExtras, type TierText } from "@/components/painel/deal-utils";
import { addDays, WEEK_HEAD, weekdayOf } from "@/lib/calendar-grid";
import { DEAL_PLAIN, DEAL_QTY_MAX, DEAL_TYPES, GET_KINDS, GET_QTY_MAX, TIERS_MAX, TIERS_MIN, dealCond, dealGoal, dealNames, dealRule, dealValue, dealWhen, type DealReceive, type DealTerms, type DealType } from "@/lib/deal";
import { centsToInput, MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { stem } from "@/lib/search-text";
import { normalize } from "@/lib/utils";
import { itemsTitle, type StoreKind } from "@/lib/verticals";
import type { AskField, Cant } from "./agent";
import { oneLine, sameSection, type DealMenu } from "./menu";

/**
 * O que o modelo leu → campos do formulário, conferidos um por um. Só entra o que está claro; o resto vira pergunta.
 * Puro: nada daqui grava nem publica.
 */

/** Os campos do formulário da promoção, do jeito que ele mostra (R$ em texto: "5,00") */
export type DealFill = DealExtras & {
  title: string;
  description: string;
  when: "WEEK" | "DAY";
  days: number[];
  day: string;
  timed: boolean;
  /** "HH:MM"; vazio = não estava escrito (há uma pergunta em "time") */
  from: string;
  to: string;
  scope: "ALL" | "SECTIONS" | "ITEMS";
  sections: string[];
  productIds: string[];
  minQty: number;
  /** só em PAY */
  payQty: number;
  each: boolean;
  type: DealType;
  /** "20" em PERCENT, "5,00" em FIXED e PRICE, vazio em PAY, DELIVERY e TIERS. BUY: conforme getKind (vazio no brinde) */
  value: string;
  /** "40,00"; vazio = sem pedido mínimo */
  minTotal: string;
};
export type DealQuestion = { field: AskField; text: string };
/** `fill` só tem o que foi entendido; `asks` tem no máximo uma pergunta por campo */
export type DealFillResult = { fill: Partial<DealFill>; asks: DealQuestion[]; found: string[] };
export type DealReading = DealFillResult | { nothing: true; message: string };

const NOTHING = "Não achei uma promoção aí. Envie a arte com a regra ou escreva, por exemplo: toda sexta leve 3 pague 2 nas esfihas.";

/** O que o app não faz. `stop`: sem isso a promoção seria outra, então o desconto fica em branco. {area}: o nome da área de itens no menu da loja */
const CANT_TEXT: Record<Exclude<Cant, "PERIOD">, { field: AskField; stop?: true; text: string }> = {
  COMBO: { field: "discount", stop: true, text: "Itens diferentes juntos por um preço são um combo. Cadastre o combo em {area} ou escolha outro desconto aqui." },
  TWO_DISCOUNTS: { field: "discount", stop: true, text: "Aí tem dois descontos juntos, e o app faz um por promoção. Escolha um." },
  RAFFLE: { field: "discount", stop: true, text: "O app não faz sorteio nem prêmio. Escolha um desconto, se quiser." },
  SEVERAL: { field: "title", text: "Aí tem mais de uma promoção. Preenchi a primeira; crie as outras depois." },
  PAYMENT: { field: "discount", text: "O app só separa Pix, cartão e dinheiro. Confira a forma de pagamento." },
  CUSTOMER: { field: "discount", text: "O app não separa por cliente: o desconto vale para todos." },
  LIMIT: { field: "discount", text: "O app não limita a quantidade. Pause a promoção quando acabar." },
  OTHER: { field: "discount", text: "Aí tem uma condição que o app não confere. Veja se o desconto serve mesmo assim." },
};

/* ------------------------------ o que o modelo mandou ------------------------------ */

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const int = (v: unknown) => (Number.isInteger(v) ? (v as number) : typeof v === "string" && /^\d{1,3}$/.test(v.trim()) ? Number(v) : 0);
const ints = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x)))] : []);
const strs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : []);

/** "18:00", "18h", "18h30" → "HH:MM"; null = não é hora */
function clock(raw: string): string | null {
  const m = /^(\d{1,2})(?:[:h](\d{2})?)?$/i.exec(raw.replace(/\s/g, ""));
  if (!m) return null;
  const [h, min] = [Number(m[1]), Number(m[2] ?? 0)];
  if (h > 24 || min > 59 || (h === 24 && min)) return null;
  return `${String(h % 24).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** centavos; null = não dá para ler ou fora do que o formulário aceita */
function cents(raw: string): number | null {
  const v = raw ? parseMoney(raw) : 0;
  return v > 0 && v <= MAX_MONEY_CENTS ? v : null;
}

/** Texto que acaba numa palavra inteira */
function fit(raw: string, max: number): string {
  const all = oneLine(raw, max + 1);
  if (all.length <= max) return all;
  const cut = all.slice(0, max);
  return oneLine(cut.lastIndexOf(" ") > max / 2 ? cut.slice(0, cut.lastIndexOf(" ")) : cut, max);
}

/* ------------------------------- o que participa ------------------------------- */

const LINK = new Set("a o as os e de da do das dos em no na nos nas com um uma todo toda todos todas qualquer".split(" "));
const words = (s: string) => normalize(s).split(" ").filter((w) => w && !LINK.has(w)).map(stem);
const starts = (long: string[], short: string[]) => short.every((w, i) => long[i] === w);

type Picked = { sections: string[]; productIds: string[] };

/** nomes fora da lista que ainda são procurados no cardápio: uma arte não cita mais que isto */
const MAX_NAMED = 60;
/** As palavras de cada seção e item, prontas uma vez por leitura (o cardápio pode ter milhares de itens) */
const indexes = new WeakMap<DealMenu, { sections: { s: string; w: string[] }[]; items: { id: string; w: string[]; /** com o tamanho num pedaço só: ["suco", "uva", "500ml"] */ g: string[] }[] }>();
function indexOf(menu: DealMenu) {
  const known = indexes.get(menu);
  if (known) return known;
  const made = { sections: menu.sections.map((s) => ({ s, w: words(s) })), items: menu.items.map((it) => ({ id: it.id, w: words(it.name), g: sized(it.name) })) };
  indexes.set(menu, made);
  return made;
}

/** O nome escrito na arte → seção ou itens da loja, mesmo com plural, acento ou caixa diferente; null = a loja não tem */
export function matchNamed(name: string, menu: DealMenu): Picked | null {
  const want = words(name);
  if (!want.length) return null;
  const { sections, items } = indexOf(menu);
  const same = (w: string[]) => w.length === want.length && starts(w, want);
  // o nome inteiro primeiro; depois o que começa por ele ("pizza" = "Pizzas salgadas" e "Pizzas doces")
  for (const hit of [same, (w: string[]) => starts(w, want)]) {
    const s = sections.filter((x) => hit(x.w));
    if (s.length) return { sections: s.map((x) => x.s), productIds: [] };
    const p = items.filter((x) => hit(x.w));
    if (p.length) return p.length <= DEAL_ITEMS_MAX ? { sections: [], productIds: p.map((x) => x.id) } : null;
  }
  return null;
}

const UNIT: [RegExp, string, number][] = [[/^(l|lt|lts|litros?)$/, "ml", 1000], [/^ml$/, "ml", 1], [/^(kg|kgs|kilos?|quilos?)$/, "g", 1000], [/^(g|gr|grs|gramas?)$/, "g", 1]];
/** As palavras do nome, com o tamanho num pedaço só e na mesma medida: "Suco 1,5 L" e "suco 1500ml" são iguais */
function sized(name: string): string[] {
  const joined = name.replace(/(\d+(?:[.,]\d+)?)\s*(ml|litros?|lts?|l|kgs?|kilos?|quilos?|gramas?|grs?|g)(?![\p{L}\d])/giu, (all, n: string, unit: string) => {
    const u = UNIT.find(([re]) => re.test(unit.toLowerCase()));
    return u ? ` ${Math.round(Number(n.replace(",", ".")) * u[2])}${u[1]} ` : all;
  });
  return words(joined);
}
const isSize = (w: string) => /^\d+(ml|g)$/.test(w);
/** enfeite da arte: "suco natural geladinho" é o "Suco" do cardápio */
const FANCY = new Set("natural gelado gelada geladinho delicioso deliciosa gostoso gostosa casa sabor escolha sua seu nosso nossa copo garrafa unidade so apenas".split(" "));

/** O que o cliente leva, com as palavras da arte → todos os itens assim, em qualquer seção: "suco de 500 ml" são todos os sucos de 500 ml */
export function matchGift(name: string, menu: DealMenu): string[] {
  const full = sized(name);
  const { items } = indexOf(menu);
  for (const want of [full, full.filter((w) => !FANCY.has(w))]) {
    const head = want[0];
    if (!head || isSize(head) || /^\d+$/.test(head)) continue;
    // o nome do item começa pela mesma palavra: "Salada com suco" não é suco
    const hit = items.filter((x) => x.g[0] === head && want.every((w) => x.g.includes(w)));
    if (hit.length) return hit.map((x) => x.id);
  }
  return [];
}

/** O presente: o que o modelo marcou mais o que o nome acha no cardápio inteiro. `size`: o tamanho escrito que nenhum item mostra */
function readGift(r: Record<string, unknown>, menu: DealMenu): { sections: string[]; productIds: string[]; lost: string[]; size: string } {
  const sections = new Set(ints(r.getSections).flatMap((n) => menu.sections[n - 1] ?? []));
  const ids = new Set(ints(r.getItems).flatMap((n) => menu.sent[n - 1]?.id ?? []));
  const names = strs(r.getNames).filter((n) => normalize(n));
  const seen = names.slice(0, MAX_NAMED);
  const given = sections.size + ids.size > 0;
  const { items } = indexOf(menu);
  const byId = new Map(items.map((x) => [x.id, x.g]));
  const inSection = (id: string) => menu.items.some((it) => it.id === id && [...sections].some((s) => sameSection(s, it.section)));
  const wantSizes = seen.map((n) => sized(n).filter(isSize));
  // só quando todo nome diz o tamanho dá para tirar os de outro tamanho
  const sizes = seen.length && wantSizes.every((w) => w.length) ? new Set(wantSizes.flat()) : new Set<string>();
  const fits = (id: string) => (byId.get(id) ?? []).some((w) => sizes.has(w));
  const other = (id: string) => sizes.size > 0 && !fits(id) && (byId.get(id) ?? []).some(isSize);

  const hits = new Set<string>();
  const lost: string[] = names.slice(MAX_NAMED).map((n) => oneLine(n, 40));
  const heads: string[] = [];
  for (const name of seen) {
    const found = matchGift(name, menu);
    found.forEach((id) => hits.add(id));
    if (found.length) continue;
    const named = matchNamed(name, menu);
    if (named && !given) {
      named.sections.forEach((s) => sections.add(s));
      named.productIds.forEach((id) => ids.add(id));
    } else if (!named && !given) lost.push(oneLine(name, 40));
    else if (!named && seen.length > 1) heads.push(name);
  }
  for (const id of ids) if (other(id)) ids.delete(id);
  if (sizes.size && sections.size) {
    // a seção tem outros tamanhos: ficam só os itens do tamanho escrito
    if (!hits.size) {
      const inside = menu.items.filter((it) => inSection(it.id)).map((it) => it.id);
      const right = inside.filter(fits);
      if (right.length) right.forEach((id) => ids.add(id));
      else if (inside.some((id) => (byId.get(id) ?? []).some(isSize))) inside.filter((id) => !other(id)).forEach((id) => ids.add(id));
    }
    if (hits.size || ids.size) sections.clear();
  }
  for (const id of hits) if (!inSection(id)) ids.add(id);
  if (sections.size && ids.size) {
    for (const it of menu.items) if (inSection(it.id)) ids.add(it.id);
    sections.clear();
  }
  const productIds = menu.items.filter((it) => ids.has(it.id)).map((it) => it.id);
  // vários nomes e um que não aparece no que foi marcado: a loja confere
  const near = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  const got = [...productIds.map((id) => byId.get(id)?.[0] ?? ""), ...[...sections].flatMap(words)].filter(Boolean);
  for (const name of heads) if (!got.some((g) => near(g, sized(name)[0] ?? ""))) lost.push(oneLine(name, 40));
  const some = productIds.length + sections.size > 0;
  const shown = sections.size ? menu.items.filter((it) => inSection(it.id)).map((it) => it.id) : productIds;
  const [size] = sizes;
  return { sections: menu.sections.filter((s) => sections.has(s)), productIds, lost, size: some && size && !shown.some(fits) ? size.replace(/(\d)(ml|g)$/, "$1 $2") : "" };
}

/* ---------------------------------- montagem --------------------------------- */

const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const listed = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? ""));
const PLAIN = { startDay: null, endDay: null, from: "00:00", to: "00:00" };

/** null = o modelo respondeu fora do formato. `today`: o dia de hoje no relógio da loja; `kind`: serviço diz "no local" em vez de "na retirada", e a área de itens tem o nome do menu */
export function fillDeal(raw: unknown, menu: DealMenu, today: string, kind?: StoreKind): DealReading | null {
  if (!raw || typeof raw !== "object" || typeof (raw as { promo?: unknown }).promo !== "boolean") return null;
  const r = raw as Record<string, unknown>;
  if (!r.promo) return { nothing: true, message: NOTHING };

  const fill: Partial<DealFill> = {};
  const found: string[] = [];
  const asks = new Map<AskField, string[]>();
  const ask = (field: AskField, text: string) => asks.set(field, [...new Set([...(asks.get(field) ?? []), text])]);
  const unsure = new Set(strs(r.unsure));
  const cant = strs(r.cant).filter((c): c is Cant => c === "PERIOD" || Object.hasOwn(CANT_TEXT, c));

  /* quando */
  const days = ints(r.days).filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  const date = str(r.date);
  if (unsure.has("days")) {
    const hint = date && realDay(date) ? `só em ${ddmm(date)}` : days.length ? dealWhen({ days, ...PLAIN }).toLowerCase() : "";
    ask("days", hint ? `Não ficou claro se vale ${hint}. Escolha quando vale.` : "Quando vale? Escolha os dias.");
  } else if (date) {
    if (!realDay(date) || date > addDays(today, 366)) ask("days", "Não entendi a data. Escolha quando vale.");
    else if (date < today) ask("days", `O dia ${ddmm(date)} já passou. Escolha quando vale.`);
    else if (days.length && !days.includes(weekdayOf(date)))
      ask("days", `O dia ${ddmm(date)} cai em ${WEEK_HEAD[weekdayOf(date)].long}, mas está escrito ${listed(days.map((d) => WEEK_HEAD[d].long))}. Escolha o dia certo.`);
    else {
      Object.assign(fill, { when: "DAY", day: date, days: [] });
      found.push(date === today ? "Só hoje" : `Só em ${ddmm(date)}`);
    }
  } else if (days.length) {
    Object.assign(fill, { when: "WEEK", days, day: "" });
    found.push(dealWhen({ days, ...PLAIN }));
  }
  if (cant.includes("PERIOD")) {
    asks.delete("days");
    ask("days", fill.when ? "A promoção tem data para acabar. O app repete toda semana: pause quando terminar." : "O app não marca um período. Escolha os dias da semana ou um dia só.");
  } else if (!fill.when && !asks.has("days")) ask("days", "Quando vale? Escolha os dias.");

  /* horário */
  const [rawFrom, rawTo] = [str(r.from), str(r.to)];
  const [from, to] = [clock(rawFrom), clock(rawTo)];
  if (unsure.has("time") || ((rawFrom || rawTo) && !from && !to)) ask("time", "Não entendi o horário. Confira se vale o dia todo.");
  else if (!from && !to) fill.timed = false;
  else if (from && to && from === to) {
    if (from === "00:00") fill.timed = false;
    else ask("time", "O começo e o fim estão iguais. Confira o horário.");
  } else {
    Object.assign(fill, { timed: true, from: from ?? "", to: to ?? "" });
    if (from && to) found.push(`Das ${from} às ${to}`);
    else ask("time", from ? `Começa às ${from}. Até que horas vale?` : `Termina às ${to}. A partir de que horas vale?`);
  }

  /* o que participa */
  const type = DEAL_TYPES.find((t) => t === r.type);
  const sections = new Set(ints(r.sections).flatMap((n) => menu.sections[n - 1] ?? []));
  const ids = new Set(ints(r.items).flatMap((n) => menu.sent[n - 1]?.id ?? []));
  // o que se leva não é o que se compra, mesmo que o modelo repita o nome nos dois lugares
  const gifts = new Set(type === "BUY" ? strs(r.getNames).map(normalize) : []);
  const missing = strs(r.missing).filter((name) => normalize(name) && !gifts.has(normalize(name)));
  // o que passou do limite não some calado: conta como não achado e a loja confere
  const lost = missing.slice(MAX_NAMED).map((name) => oneLine(name, 40));
  for (const name of missing.slice(0, MAX_NAMED)) {
    const hit = matchNamed(name, menu);
    if (!hit) lost.push(oneLine(name, 40));
    hit?.sections.forEach((s) => sections.add(s));
    hit?.productIds.forEach((id) => ids.add(id));
  }
  const some = sections.size + ids.size > 0;
  if (sections.size && ids.size) {
    // o formulário tem seções ou itens, não os dois
    for (const it of menu.items) if ([...sections].some((s) => sameSection(s, it.section))) ids.add(it.id);
    sections.clear();
  }
  const productIds = menu.items.filter((it) => ids.has(it.id)).map((it) => it.id);
  const names = sections.size ? menu.sections.filter((s) => sections.has(s)) : menu.items.filter((it) => ids.has(it.id)).map((it) => it.name);
  const all = !some && !lost.length && (r.scope === "ALL" || (type === "DELIVERY" && r.scope === "UNKNOWN"));
  const not = `Não achei ${listed(lost.slice(0, 2).map((n) => `“${n}”`))} no seu cardápio.`;
  // compre e leve: aqui é a compra, e não onde o desconto entra
  const buy = type === "BUY" && r.get !== "SAME";
  if (unsure.has("scope") || (some && r.scope === "ALL"))
    ask("scope", names.length ? `Não ficou claro o que participa. Parece ser ${listed(names.slice(0, 3).map((n) => oneLine(n, 40)))}. Confirme.` : "O que participa? Escolha a loja toda, seções ou itens.");
  else if (all) {
    Object.assign(fill, { scope: "ALL", sections: [], productIds: [] });
    found.push("Na loja toda");
  } else if (!some) ask("scope", lost.length ? `${not} Escolha o que participa.` : "O que participa? Escolha a loja toda, seções ou itens.");
  else if (productIds.length > DEAL_ITEMS_MAX) ask("scope", "São itens demais para marcar um por um. Escolha as seções que participam.");
  else {
    if (sections.size) {
      Object.assign(fill, { scope: "SECTIONS", sections: names, productIds: [] });
      found.push(buy ? `Na compra de ${names.length > 3 ? `${names.length} seções` : listed(names)}` : names.length > 3 ? `Em ${names.length} seções` : `${names.length > 1 ? "Nas seções" : "Na seção"} ${listed(names)}`);
    } else {
      Object.assign(fill, { scope: "ITEMS", sections: [], productIds });
      found.push(buy ? `Na compra de ${names.length > 1 ? `${names.length} itens escolhidos` : names[0]}` : names.length > 1 ? `Em ${names.length} itens escolhidos` : `Só em ${names[0]}`);
    }
    if (lost.length) ask("scope", `${not} Confira o que participa.`);
  }

  /* desconto */
  const minQty = int(r.minQty);
  // nas faixas, a quantidade está nelas
  const qtyOk = type === "TIERS" || (!unsure.has("minQty") && minQty >= 0 && minQty <= DEAL_QTY_MAX);
  const stop = cant.some((c) => c !== "PERIOD" && CANT_TEXT[c].stop);
  let least = str(r.minTotal);
  if (!stop) {
    const got = unsure.has("discount") ? "Não ficou claro qual é o desconto. Escolha o tipo e o valor." : type === "BUY" ? readBuy(r, menu, minQty, qtyOk, unsure.has("gift"), kind) : type === "TIERS" ? readSteps(r) : readRule(r, type, minQty, qtyOk);
    if (typeof got === "string") ask("discount", got);
    else {
      Object.assign(fill, got.fill);
      found.push(...(Array.isArray(got.text) ? got.text : [got.text]));
      for (const text of got.asks ?? []) ask("discount", text);
    }
    if (!qtyOk && type !== "PAY") ask("minQty", minQty > DEAL_QTY_MAX ? `O app aceita até ${DEAL_QTY_MAX} itens. Quantos o cliente precisa levar?` : "Quantos itens o cliente precisa levar?");
    else if (qtyOk && (minQty || fill.type)) fill.minQty = type === "TIERS" ? 1 : Math.max(1, minQty);

    /* teto, pagar e receber: o que a arte não diz fica sem condição */
    const cap = str(r.maxOff);
    const percent = fill.type === "PERCENT" || (fill.type === "BUY" && fill.getKind === "PERCENT") || (fill.type === "TIERS" && fill.tiers?.some((t) => t.kind === "PERCENT"));
    fill.maxOff = "";
    if (cap && parseMoney(cap) !== 0 && fill.type) {
      if (!percent) ask("discount", "O desconto máximo só vale em desconto de %. Confira o valor.");
      else if (!cents(cap)) ask("discount", "Não entendi o desconto máximo. Confira o valor.");
      else {
        fill.maxOff = centsToInput(cents(cap));
        found.push(`Desconto de até ${money(cents(cap))}`);
      }
    }
    const pays = strs(r.payWith);
    const receive: DealReceive = r.receive === "PICKUP" || r.receive === "DELIVERY" ? r.receive : "";
    const how = { discountType: type, payWith: (["PIX", "CARD", "CASH"] as const).filter((p) => pays.includes(p)), receive };
    if (how.payWith.length === 3) how.payWith = [];
    if (type === "DELIVERY") {
      if (how.receive === "PICKUP") {
        // não existe entrega grátis para quem retira
        delete fill.type;
        ask("discount", "Entrega grátis não vale na retirada. Escolha outro desconto.");
      }
      how.receive = "";
    }
    const cond = dealCond(how, kind);
    if (unsure.has("condition")) {
      ask("discount", cond ? `Não ficou claro se vale só ${cond}. Confira como o cliente paga e recebe.` : "Confira como o cliente paga e recebe.");
      Object.assign(fill, { payWith: [], receive: "" });
    } else {
      Object.assign(fill, { payWith: how.payWith, receive: how.receive });
      if (cond) found.push(`Só ${cond}`);
    }
    // "a partir de R$ 50, R$ 5": é a primeira faixa, e não um pedido mínimo a mais
    if (fill.type === "TIERS" && fill.tierBy === "MONEY" && cents(least) && centsToInput(cents(least)) === fill.tiers?.[0]?.from) least = "";
  }
  if (!least || parseMoney(least) === 0) fill.minTotal = "";
  else if (cents(least)) {
    fill.minTotal = centsToInput(cents(least));
    found.push(`Pedido mínimo de ${money(cents(least))}`);
  } else ask("discount", "Não entendi o pedido mínimo. Confira o valor.");

  /* o que o app não faz, e o nome */
  for (const c of cant) if (c !== "PERIOD") ask(CANT_TEXT[c].field, CANT_TEXT[c].text.replace("{area}", itemsTitle(kind ?? "retail")));
  if (!found.length && !cant.length && !lost.length && !unsure.size) return { nothing: true, message: NOTHING };
  const title = fit(str(r.title), DEAL_TITLE_MAX);
  if (title.length >= 2) fill.title = title;
  else ask("title", "Dê um nome para a promoção.");
  if (unsure.has("title") && fill.title) ask("title", "Confira o nome da promoção.");
  fill.description = fit(str(r.note), DEAL_TEXT_MAX);

  const order: AskField[] = ["days", "time", "scope", "minQty", "discount", "title"];
  return { fill, asks: order.flatMap((field) => (asks.has(field) ? [{ field, text: asks.get(field)!.join(" ") }] : [])), found };
}

/** `text`: o que entendi; `asks`: o que ainda falta, mesmo com o tipo já escolhido */
type Rule = { fill: Partial<DealFill>; text: string | string[]; asks?: string[] };
const percentOf = (raw: string) => {
  const digits = raw.replace(/[\s%]/g, "");
  const v = /^\d{1,3}$/.test(digits) ? Number(digits) : 0;
  return v >= 1 && v <= 100 ? v : 0;
};
const TERMS: DealTerms = { ...DEAL_PLAIN, discountType: "FIXED", discountValue: 0, minQty: 1, payQty: null, each: false, sections: [], productIds: [], minTotal: 0 };

/** Compre e leve: o tipo já entra, e o que faltar (o item, o preço) vira pergunta */
function readBuy(r: Record<string, unknown>, menu: DealMenu, minQty: number, qtyOk: boolean, unsure: boolean, kind?: StoreKind): Rule {
  const asks: string[] = [];
  const same = r.get === "SAME";
  const gift = same ? { sections: [], productIds: [], lost: [], size: "" } : readGift(r, menu);
  const label = listed([...gift.sections, ...menu.items.filter((it) => gift.productIds.includes(it.id)).map((it) => it.name)].slice(0, 3).map((n) => oneLine(n, 40)));
  const not = gift.lost.length ? `Não achei ${listed(gift.lost.slice(0, 2).map((n) => `“${n}”`))} no seu cardápio.` : "";
  const some = same || gift.sections.length + gift.productIds.length > 0;
  let getScope: DealExtras["getScope"] = same ? "SAME" : gift.sections.length ? "SECTIONS" : gift.productIds.length ? "ITEMS" : "";
  if (unsure) {
    asks.push(label ? `Não ficou claro o que o cliente leva. Parece ser ${label}. Escolha.` : "Não ficou claro o que o cliente leva. Escolha.");
    getScope = "";
  } else if (!some) asks.push(`${not} Escolha o que o cliente leva.`.trim());
  else if (gift.productIds.length > DEAL_ITEMS_MAX) {
    asks.push("São itens demais para marcar um por um. Escolha as seções que o cliente leva.");
    getScope = "";
  } else if (not) asks.push(`${not} Confira o que o cliente leva.`);
  else if (gift.size) asks.push(`Está escrito ${gift.size}, mas o nome ${gift.productIds.length === 1 ? "do item" : "dos itens"} não diz o tamanho. Confira o que o cliente leva.`);

  const how = GET_KINDS.find((k) => k === r.getKind);
  const getKind = how ?? "PRICE";
  const raw = how ? str(r.value) : "";
  const value = getKind === "FREE" ? 0 : getKind === "PERCENT" ? percentOf(raw) : (cents(raw) ?? 0);
  if (getKind !== "FREE" && !value) asks.push(getKind === "PERCENT" ? "De quantos % é o desconto do item que o cliente leva?" : getKind === "FIXED" ? "De quantos reais é o desconto do item que o cliente leva?" : "Por quanto sai o item que o cliente leva?");
  const qty = int(r.getQty);
  if (qty > GET_QTY_MAX) asks.push(`O app aceita até ${GET_QTY_MAX} itens para levar. Escolha quantos.`);
  const getQty = qty >= 1 && qty <= GET_QTY_MAX ? qty : 1;
  const each = r.each !== false;

  const [getSections, getProductIds] = [getScope === "SECTIONS" ? gift.sections : [], getScope === "ITEMS" ? gift.productIds : []];
  const text: string[] = [];
  if (value || getKind === "FREE") {
    // sem saber o item, a frase não diz qual
    const d: DealTerms = { ...TERMS, discountType: "BUY", discountValue: value, minQty: Math.max(1, qtyOk ? minQty : 1), getKind, getQty, getSections, getProductIds: getScope ? getProductIds : ["?"] };
    const goal = getScope ? dealGoal(d, kind, dealNames(menu.items)) : dealValue(d, kind);
    text.push(goal.charAt(0).toUpperCase() + goal.slice(1));
  }
  if (getProductIds.length > 1) text.push(`${getProductIds.length} itens para o cliente escolher`);
  if (!same && qtyOk && minQty > 1) text.push(`Comprando ${minQty}`);
  if (!each) text.push("Uma vez por pedido");
  return { fill: { type: "BUY", value: !value ? "" : getKind === "PERCENT" ? String(value) : centsToInput(value), each, getScope, getSections, getProductIds, getQty, getKind }, text, asks };
}

/** Faixas: o que deu para ler entra em ordem; a primeira que não serve vira pergunta */
function readSteps(r: Record<string, unknown>): Rule | string {
  const by = r.tierBy === "MONEY" ? "MONEY" : "QTY";
  const rows = (Array.isArray(r.tiers) ? r.tiers : []).slice(0, 20).flatMap((x): (TierText & { n: number })[] => {
    if (!x || typeof x !== "object") return [];
    const t = x as Record<string, unknown>;
    const kind = t.kind === "FIXED" ? "FIXED" : "PERCENT";
    const n = by === "QTY" ? int(t.from) : (cents(str(t.from)) ?? 0);
    const value = kind === "PERCENT" ? percentOf(str(t.value)) : (cents(str(t.value)) ?? 0);
    return n || value ? [{ n, from: !n ? "" : by === "QTY" ? String(n) : centsToInput(n), kind, value: !value ? "" : kind === "PERCENT" ? String(value) : centsToInput(value) }] : [];
  });
  if (!rows.length) return "Quais são as faixas de desconto? Escolha o tipo e os valores.";
  // sem o "a partir de", a faixa fica no lugar em que estava escrita
  if (rows.every((t) => t.n)) rows.sort((a, b) => a.n - b.n);
  const tiers = rows.slice(0, TIERS_MAX).map(({ from, kind, value }): TierText => ({ from, kind, value }));
  const one = tiers.length < TIERS_MIN;
  if (one) tiers.push({ from: "", kind: tiers[0].kind, value: "" });
  const read = readTiers(by, tiers);
  const asks = [
    r.tierBy !== "MONEY" && r.tierBy !== "QTY" && "As faixas são por quantidade ou por valor? Confira.",
    one ? "Só entendi uma das faixas. Diga as outras faixas." : read.error,
    rows.length > TIERS_MAX && `O app aceita até ${TIERS_MAX} faixas. Fiquei com as primeiras.`,
  ].filter((t): t is string => Boolean(t));
  return { fill: { type: "TIERS", value: "", each: false, tierBy: by, tiers }, text: read.error ? "Quanto mais, maior o desconto" : dealRule({ ...TERMS, discountType: "TIERS", tiers: read.tiers }), asks };
}

/** Tipo, valor e quantidade; texto = a pergunta, quando não dá para saber */
function readRule(r: Record<string, unknown>, type: DealType | undefined, minQty: number, qtyOk: boolean): Rule | string {
  const raw = str(r.value);
  const taking = qtyOk && minQty > 1 ? ` levando ${minQty}` : "";
  if (type === "PERCENT") {
    const value = percentOf(raw);
    if (!value) return "De quanto é o desconto? Use uma porcentagem inteira, de 1 a 100.";
    return { fill: { type, value: String(value), each: false }, text: `${value}% de desconto${taking}` };
  }
  if (type === "FIXED") {
    const value = cents(raw);
    if (!value) return "De quanto é o desconto em R$?";
    const each = r.each === true;
    const when = !each ? taking : !qtyOk ? "" : minQty > 1 ? ` a cada ${minQty}` : " em cada item";
    return { fill: { type, value: centsToInput(value), each }, text: `${money(value)} de desconto${when}` };
  }
  if (type === "PAY") {
    const pay = int(r.payQty);
    if (!qtyOk || pay < 1 || pay >= minQty) return "Leva quantos e paga quantos?";
    return { fill: { type, value: "", payQty: pay, each: false }, text: `Leve ${minQty}, pague ${pay}` };
  }
  if (type === "PRICE") {
    const value = cents(raw);
    if (!value) return "Qual é o preço da promoção?";
    return { fill: { type, value: centsToInput(value), each: false }, text: !qtyOk ? `Por ${money(value)}` : minQty > 1 ? `${minQty} por ${money(value)}` : `Cada item por ${money(value)}` };
  }
  if (type === "DELIVERY") return { fill: { type, value: "", each: false }, text: `Entrega grátis${taking}` };
  return "Qual é o desconto? Escolha o tipo e o valor.";
}
