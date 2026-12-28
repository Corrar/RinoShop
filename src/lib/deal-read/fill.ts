import { DEAL_ITEMS_MAX, DEAL_TEXT_MAX, DEAL_TITLE_MAX, realDay } from "@/components/painel/deal-utils";
import { addDays, WEEK_HEAD, weekdayOf } from "@/lib/calendar-grid";
import { DEAL_QTY_MAX, DEAL_TYPES, dealWhen, type DealType } from "@/lib/deal";
import { centsToInput, MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { stem } from "@/lib/search-text";
import { normalize } from "@/lib/utils";
import type { AskField, Cant } from "./agent";
import { oneLine, sameSection, type DealMenu } from "./menu";

/**
 * O que o modelo leu → campos do formulário, conferidos um por um. Só entra o que está claro; o resto vira pergunta.
 * Puro: nada daqui grava nem publica.
 */

/** Os campos do formulário da promoção, do jeito que ele mostra (R$ em texto: "5,00") */
export type DealFill = {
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
  /** "20" em PERCENT, "5,00" em FIXED e PRICE, vazio em PAY e DELIVERY */
  value: string;
  /** "40,00"; vazio = sem pedido mínimo */
  minTotal: string;
};
export type DealQuestion = { field: AskField; text: string };
/** `fill` só tem o que foi entendido; `asks` tem no máximo uma pergunta por campo */
export type DealFillResult = { fill: Partial<DealFill>; asks: DealQuestion[]; found: string[] };
export type DealReading = DealFillResult | { nothing: true; message: string };

const NOTHING = "Não achei uma promoção aí. Envie a arte com a regra ou escreva, por exemplo: toda sexta leve 3 pague 2 nas esfihas.";

/** O que o app não faz. `stop`: sem isso a promoção seria outra, então o desconto fica em branco */
const CANT_TEXT: Record<Exclude<Cant, "PERIOD">, { field: AskField; stop?: true; text: string }> = {
  GIFT: { field: "discount", stop: true, text: "O app ainda não dá outro item de presente. Escolha um desconto no lugar." },
  COMBO: { field: "discount", stop: true, text: "Itens diferentes juntos por um preço são um combo. Cadastre o combo em Produtos ou escolha outro desconto aqui." },
  TWO_DISCOUNTS: { field: "discount", stop: true, text: "Aí tem dois descontos juntos, e o app faz um por promoção. Escolha um." },
  SECOND_OFF: { field: "discount", stop: true, text: "O app não dá desconto só no segundo item. Escolha outro desconto." },
  RAFFLE: { field: "discount", stop: true, text: "O app não faz sorteio nem prêmio. Escolha um desconto, se quiser." },
  SEVERAL: { field: "title", text: "Aí tem mais de uma promoção. Preenchi a primeira; crie as outras depois." },
  PAYMENT: { field: "discount", text: "O app não separa por forma de pagamento: o desconto vale para todas." },
  CUSTOMER: { field: "discount", text: "O app não separa por cliente: o desconto vale para todos." },
  PICKUP: { field: "discount", text: "O app não separa retirada de entrega: o desconto vale para as duas." },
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
const indexes = new WeakMap<DealMenu, { sections: { s: string; w: string[] }[]; items: { id: string; w: string[] }[] }>();
function indexOf(menu: DealMenu) {
  const known = indexes.get(menu);
  if (known) return known;
  const made = { sections: menu.sections.map((s) => ({ s, w: words(s) })), items: menu.items.map((it) => ({ id: it.id, w: words(it.name) })) };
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

/* ---------------------------------- montagem --------------------------------- */

const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const listed = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? ""));
const PLAIN = { startDay: null, endDay: null, from: "00:00", to: "00:00" };

/** null = o modelo respondeu fora do formato. `today`: o dia de hoje no relógio da loja */
export function fillDeal(raw: unknown, menu: DealMenu, today: string): DealReading | null {
  if (!raw || typeof raw !== "object" || typeof (raw as { promo?: unknown }).promo !== "boolean") return null;
  const r = raw as Record<string, unknown>;
  if (!r.promo) return { nothing: true, message: NOTHING };

  const fill: Partial<DealFill> = {};
  const found: string[] = [];
  const asks = new Map<AskField, string[]>();
  const ask = (field: AskField, text: string) => asks.set(field, [...new Set([...(asks.get(field) ?? []), text])]);
  const unsure = new Set(strs(r.unsure));
  // entrega grátis só vale mesmo na entrega: "só na entrega" não é uma condição que falta
  const cant = strs(r.cant).filter((c): c is Cant => (c === "PERIOD" || Object.hasOwn(CANT_TEXT, c)) && !(c === "PICKUP" && r.type === "DELIVERY"));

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
  const missing = strs(r.missing).filter((name) => normalize(name));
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
      found.push(names.length > 3 ? `Em ${names.length} seções` : `${names.length > 1 ? "Nas seções" : "Na seção"} ${listed(names)}`);
    } else {
      Object.assign(fill, { scope: "ITEMS", sections: [], productIds });
      found.push(names.length > 1 ? `Em ${names.length} itens escolhidos` : `Só em ${names[0]}`);
    }
    if (lost.length) ask("scope", `${not} Confira o que participa.`);
  }

  /* desconto */
  const minQty = int(r.minQty);
  const qtyOk = !unsure.has("minQty") && minQty >= 0 && minQty <= DEAL_QTY_MAX;
  const stop = cant.some((c) => c !== "PERIOD" && CANT_TEXT[c].stop);
  if (!stop) {
    const got = unsure.has("discount") ? "Não ficou claro qual é o desconto. Escolha o tipo e o valor." : readRule(r, type, minQty, qtyOk);
    if (typeof got === "string") ask("discount", got);
    else {
      Object.assign(fill, got.fill);
      found.push(got.text);
    }
    if (!qtyOk && type !== "PAY") ask("minQty", minQty > DEAL_QTY_MAX ? `O app aceita até ${DEAL_QTY_MAX} itens. Quantos o cliente precisa levar?` : "Quantos itens o cliente precisa levar?");
    else if (qtyOk && (minQty || fill.type)) fill.minQty = Math.max(1, minQty);
  }
  const minTotal = str(r.minTotal);
  if (!minTotal || parseMoney(minTotal) === 0) fill.minTotal = "";
  else if (cents(minTotal)) {
    fill.minTotal = centsToInput(cents(minTotal));
    found.push(`Pedido mínimo de ${money(cents(minTotal))}`);
  } else ask("discount", "Não entendi o pedido mínimo. Confira o valor.");

  /* o que o app não faz, e o nome */
  for (const c of cant) if (c !== "PERIOD") ask(CANT_TEXT[c].field, CANT_TEXT[c].text);
  if (!found.length && !cant.length && !lost.length && !unsure.size) return { nothing: true, message: NOTHING };
  const title = fit(str(r.title), DEAL_TITLE_MAX);
  if (title.length >= 2) fill.title = title;
  else ask("title", "Dê um nome para a promoção.");
  if (unsure.has("title") && fill.title) ask("title", "Confira o nome da promoção.");
  fill.description = fit(str(r.note), DEAL_TEXT_MAX);

  const order: AskField[] = ["days", "time", "scope", "minQty", "discount", "title"];
  return { fill, asks: order.flatMap((field) => (asks.has(field) ? [{ field, text: asks.get(field)!.join(" ") }] : [])), found };
}

/** Tipo, valor e quantidade; texto = a pergunta, quando não dá para saber */
function readRule(r: Record<string, unknown>, type: DealType | undefined, minQty: number, qtyOk: boolean): { fill: Partial<DealFill>; text: string } | string {
  const raw = str(r.value);
  const taking = qtyOk && minQty > 1 ? ` levando ${minQty}` : "";
  if (type === "PERCENT") {
    const digits = raw.replace(/[\s%]/g, "");
    const value = /^\d{1,3}$/.test(digits) ? Number(digits) : 0;
    if (value < 1 || value > 100) return "De quanto é o desconto? Use uma porcentagem inteira, de 1 a 100.";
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
