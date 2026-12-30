/** Promoção do dia no painel: leitura do formulário, situação na lista e textos. Puro, para a tela, o servidor e os testes. */
import { z } from "zod";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import type { PaymentMethod } from "@/lib/cart";
import { DEAL_QTY_MAX, DEAL_TYPES, GET_KINDS, GET_QTY_MAX, TIERS_MAX, TIERS_MIN, buyPlan, byCount, bySet, dealGap, dealLive, dealSaves, giftOff, inDeal, inGift, nextDealDay, reais, sameItems, type Deal, type DealReceive, type DealTier, type GetKind } from "@/lib/deal";
import { dealToday } from "@/lib/deal-today";
import { storeFeeRange } from "@/lib/delivery-text";
import { MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { neverOpens, parseHours } from "@/lib/hours";
import { slotDay } from "@/lib/preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { freeDeliveryIdle, type CouponIdle } from "./coupon-utils";
import { imageUrl } from "./schemas";

export const DEAL_TITLE_MAX = 60;
export const DEAL_TEXT_MAX = 200;
/** itens escolhidos um a um; quem quer mais usa a seção ou a loja toda */
export const DEAL_ITEMS_MAX = 300;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Dia que existe no calendário ("2027-02-31" não existe) */
export function realDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** Lista de textos que a tela mandou em JSON; qualquer outra coisa vira lista vazia */
function list(raw: string | undefined): string[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))] : [];
  } catch {
    return [];
  }
}

/** Valor digitado → % inteiro ou centavos; NaN = não dá para ler */
export function readDiscount(type: string, text: string | undefined): number {
  if (type !== "PERCENT") return parseMoney(text);
  const digits = String(text ?? "").replace(/[\s%]/g, "");
  return /^\d{1,3}$/.test(digits) ? Number(digits) : Number.NaN;
}

/** Uma faixa como a tela mostra: "2" (itens) ou "50,00" (R$), e "10" (%) ou "5,00" (R$) */
export type TierText = { from: string; kind: DealTier["kind"]; value: string };
function tierList(raw: string | undefined): TierText[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(v)) return [];
    return v.slice(0, TIERS_MAX + 1).map((x) => {
      const t = (x ?? {}) as Record<string, unknown>;
      return { from: String(t.from ?? "").trim(), kind: t.kind === "FIXED" ? "FIXED" : "PERCENT", value: String(t.value ?? "").trim() };
    });
  } catch {
    return [];
  }
}

/** Os campos dos tipos novos (compre e leve, faixas, teto, pagar e receber) como a tela mostra */
export type DealExtras = {
  /** BUY: o que o cliente leva. "" = ainda sem escolha */
  getScope: "SAME" | "SECTIONS" | "ITEMS" | "";
  getSections: string[];
  getProductIds: string[];
  getQty: number;
  getKind: GetKind;
  tierBy: DealTier["by"];
  tiers: TierText[];
  /** "15,00"; vazio = sem teto */
  maxOff: string;
  /** vazio = qualquer forma */
  payWith: PaymentMethod[];
  receive: DealReceive;
};
export const NO_EXTRAS: DealExtras = { getScope: "", getSections: [], getProductIds: [], getQty: 1, getKind: "PRICE", tierBy: "QTY", tiers: [], maxOff: "", payWith: [], receive: "" };

/** As faixas digitadas → as que vão para o banco, ou a frase do que está errado na primeira que não serve */
export function readTiers(by: DealTier["by"], rows: readonly TierText[]): { tiers: DealTier[]; error: string | null } {
  const stop = (error: string) => ({ tiers: [], error });
  if (rows.length < TIERS_MIN || rows.length > TIERS_MAX) return stop(`Use de ${TIERS_MIN} a ${TIERS_MAX} faixas.`);
  const tiers: DealTier[] = [];
  for (const [i, r] of rows.entries()) {
    const n = `Faixa ${i + 1}:`;
    const from = by === "QTY" ? (/^\d{1,2}$/.test(r.from) ? Number(r.from) : 0) : r.from ? parseMoney(r.from) : 0;
    if (!(from > 0)) return stop(`${n} ${by === "QTY" ? "diga quantos itens." : "diga o valor da compra (ex.: 50,00)."}`);
    if (by === "QTY" ? from > DEAL_QTY_MAX : from > MAX_MONEY_CENTS) return stop(`${n} ${by === "QTY" ? `use até ${DEAL_QTY_MAX} itens.` : "valor alto demais."}`);
    const value = r.value ? readDiscount(r.kind, r.value) : 0;
    if (!(value > 0) || (r.kind === "PERCENT" && value > 100)) return stop(`${n} ${r.kind === "PERCENT" ? "informe uma porcentagem de 1 a 100." : "informe o valor do desconto (ex.: 5,00)."}`);
    if (value > MAX_MONEY_CENTS) return stop(`${n} valor alto demais.`);
    if (by === "MONEY" && r.kind === "FIXED" && value >= from) return stop(`${n} o desconto precisa ser menor que a compra.`);
    const last = tiers[i - 1];
    if (last && from <= last.from) return stop(`${n} peça mais do que na faixa ${i}.`);
    const same = tiers.filter((t) => t.kind === r.kind).pop();
    if (same && value <= same.value) return stop(`${n} o desconto precisa ser maior que o da faixa anterior.`);
    tiers.push({ by, from, kind: r.kind, value });
  }
  return { tiers, error: null };
}

/** Formulário → campos do banco. `today`: o dia de hoje no relógio da loja */
export const dealSchema = (today: string) =>
  z
    .object({
      title: z.string().trim().max(DEAL_TITLE_MAX, `Use no máximo ${DEAL_TITLE_MAX} caracteres.`),
      description: z.string().trim().max(DEAL_TEXT_MAX, `Use no máximo ${DEAL_TEXT_MAX} caracteres.`).default(""),
      imageUrl,
      when: z.enum(["WEEK", "DAY"], { message: "Escolha quando vale." }),
      days: z.string().default(""),
      day: z.string().default(""),
      timed: z.string().optional(),
      from: z.string().default(""),
      to: z.string().default(""),
      // "" = ainda sem escolha: conferido embaixo, junto com o resto, para a loja ver de uma vez tudo o que falta
      scope: z.enum(["ALL", "SECTIONS", "ITEMS", ""], { message: "Escolha o que participa." }).default(""),
      sections: z.string().optional(),
      productIds: z.string().optional(),
      minQty: z.string().default(""),
      each: z.string().optional(),
      discountType: z.enum([...DEAL_TYPES, ""], { message: "Escolha o tipo de promoção." }).default(""),
      discountValue: z.string().optional(),
      /** "leve minQty, pague payQty" */
      payQty: z.string().optional(),
      /** pedido mínimo em reais; vazio = sem mínimo */
      minTotal: z.string().optional(),
      /** BUY: o que o cliente leva. SAME = os mesmos itens da compra; "" = ainda sem escolha */
      getScope: z.enum(["SAME", "SECTIONS", "ITEMS", ""], { message: "Escolha o que o cliente leva." }).default(""),
      getSections: z.string().optional(),
      getProductIds: z.string().optional(),
      getQty: z.string().default("1"),
      getKind: z.enum([...GET_KINDS, ""], { message: "Escolha como o item sai." }).default(""),
      /** TIERS: por quantidade ou por valor, e as faixas em JSON (TierText[]) */
      tierBy: z.enum(["QTY", "MONEY"]).default("QTY"),
      tiers: z.string().optional(),
      /** teto do desconto em %, em reais; vazio = sem teto */
      maxOff: z.string().optional(),
      /** formas de pagamento em JSON; vazio ou todas = qualquer uma */
      payWith: z.string().optional(),
      receive: z.enum(["", "PICKUP", "DELIVERY"], { message: "Escolha como o cliente recebe." }).default(""),
    })
    .transform((v, ctx) => {
      const no = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
      // aqui, e não no campo: sem o nome, os outros avisos também precisam sair
      if (v.title.length < 2) no("title", "Dê um nome para a promoção.");
      const week = v.when === "WEEK";
      const days = week ? [...new Set(v.days.split(",").filter((d) => /^[0-6]$/.test(d)).map(Number))].sort((a, b) => a - b) : [];
      if (week && !days.length) no("days", "Escolha pelo menos um dia.");
      if (!week && !realDay(v.day)) no("day", "Escolha o dia da promoção.");
      else if (!week && v.day < today) no("day", "Esse dia já passou.");
      const timed = v.timed === "1";
      if (timed && !(TIME.test(v.from) && TIME.test(v.to))) no("from", "Diga a hora que começa e a que termina.");
      else if (timed && v.from === v.to) no("from", "A hora de começar e a de terminar precisam ser diferentes.");
      if (!v.scope) no("scope", v.discountType === "BUY" && v.getScope !== "SAME" ? "Escolha o que o cliente compra." : "Escolha o que participa.");
      const sections = v.scope === "SECTIONS" ? list(v.sections) : [];
      if (v.scope === "SECTIONS" && !sections.length) no("sections", "Escolha pelo menos uma seção.");
      const productIds = v.scope === "ITEMS" ? list(v.productIds) : [];
      if (v.scope === "ITEMS" && !productIds.length) no("productIds", "Escolha pelo menos um item.");
      if (productIds.length > DEAL_ITEMS_MAX) no("productIds", `Escolha até ${DEAL_ITEMS_MAX} itens ou use a seção.`);
      // nas faixas, a quantidade está nelas
      const minQty = v.discountType === "TIERS" ? 1 : /^\d{1,2}$/.test(v.minQty) ? Number(v.minQty) : 0;
      if (minQty < 1 || minQty > DEAL_QTY_MAX) no("minQty", `Use de 1 a ${DEAL_QTY_MAX} itens.`);
      const type = v.discountType || "FIXED";
      if (!v.discountType) no("discountType", "Escolha o tipo de promoção.");
      const pay = type === "PAY" && /^\d{1,2}$/.test((v.payQty ?? "").trim()) ? Number(v.payQty) : 0;
      if (type === "PAY" && minQty === 1) no("minQty", "O cliente precisa levar pelo menos 2 itens.");
      else if (type === "PAY" && minQty > 1 && !(pay >= 1 && pay < minQty)) no("payQty", minQty === 2 ? "Quem leva 2 paga 1." : `Quem leva ${minQty} paga de 1 a ${minQty - 1}.`);
      const least = v.minTotal?.trim() ? parseMoney(v.minTotal) : 0;
      if (!(least >= 0)) no("minTotal", "Informe o pedido mínimo (ex.: 50,00) ou deixe em branco.");
      else if (least > MAX_MONEY_CENTS) no("minTotal", "Valor alto demais.");
      // "leve e pague" e entrega grátis não têm valor: o que ficou no campo não conta
      const buy = type === "BUY";
      const value = type === "PAY" || type === "DELIVERY" || type === "TIERS" || (buy && (v.getKind === "FREE" || !v.getKind)) ? 0 : readDiscount(buy ? v.getKind : type, v.discountValue);
      // compre e leve: o que se leva, quantos e por quanto
      const getSections = buy && v.getScope === "SECTIONS" ? list(v.getSections) : [];
      const getProductIds = buy && v.getScope === "ITEMS" ? list(v.getProductIds) : [];
      const getQty = buy ? (/^\d{1,2}$/.test(v.getQty) ? Number(v.getQty) : 0) : 1;
      if (buy) {
        if (!v.getScope) no("getScope", "Escolha o que o cliente leva.");
        if (v.getScope === "SECTIONS" && !getSections.length) no("getSections", "Escolha pelo menos uma seção.");
        if (v.getScope === "ITEMS" && !getProductIds.length) no("getProductIds", "Escolha pelo menos um item.");
        if (getProductIds.length > DEAL_ITEMS_MAX) no("getProductIds", `Escolha até ${DEAL_ITEMS_MAX} itens ou use a seção.`);
        if (getQty < 1 || getQty > GET_QTY_MAX) no("getQty", `Use de 1 a ${GET_QTY_MAX} itens.`);
        if (!v.getKind) no("getKind", "Escolha como o item sai.");
        if (v.getKind === "PERCENT" && !(value >= 1 && value <= 100)) no("discountValue", "Informe uma porcentagem de 1 a 100.");
        if (v.getKind === "FIXED" && !(value > 0)) no("discountValue", "Informe o valor do desconto (ex.: 5,00).");
        if (v.getKind === "PRICE" && !(value > 0)) no("discountValue", "Informe por quanto sai o item (ex.: 2,99).");
      }
      const read = type === "TIERS" ? readTiers(v.tierBy, tierList(v.tiers)) : { tiers: [], error: null };
      if (read.error) no("tiers", read.error);
      const capped = type === "PERCENT" || (buy && v.getKind === "PERCENT") || read.tiers.some((t) => t.kind === "PERCENT");
      const maxOff = capped && v.maxOff?.trim() ? parseMoney(v.maxOff) : 0;
      if (!(maxOff >= 0)) no("maxOff", "Informe o desconto máximo (ex.: 15,00) ou deixe em branco.");
      else if (maxOff > MAX_MONEY_CENTS) no("maxOff", "Valor alto demais.");
      const pays = list(v.payWith).filter((p): p is PaymentMethod => p === "PIX" || p === "CARD" || p === "CASH");
      // veio algo e nada serve: não vira "qualquer forma"
      if (!pays.length && !/^(\[\s*\])?$/.test((v.payWith ?? "").trim())) no("payWith", "Escolha de novo as formas de pagamento.");
      if (type === "DELIVERY" && v.receive === "PICKUP") no("receive", "Entrega grátis não vale na retirada.");
      if (type === "PERCENT" && !(value >= 1 && value <= 100)) no("discountValue", "Informe uma porcentagem de 1 a 100.");
      if (v.discountType === "FIXED" && !(value > 0)) no("discountValue", "Informe o valor do desconto (ex.: 5,00).");
      if (type === "PRICE" && !(value > 0)) no("discountValue", minQty > 1 ? `Informe quanto custam os ${minQty} itens juntos (ex.: 70,00).` : "Informe por quanto sai cada item (ex.: 20,00).");
      if (v.discountType && type !== "PERCENT" && !(buy && v.getKind === "PERCENT") && value > MAX_MONEY_CENTS) no("discountValue", "Valor alto demais.");
      if (ctx.issues.length) return z.NEVER;
      return {
        title: v.title,
        description: v.description,
        imageUrl: v.imageUrl,
        days,
        startDay: week ? null : v.day,
        endDay: week ? null : v.day,
        from: timed ? v.from : "00:00",
        to: timed ? v.to : "00:00",
        sections,
        productIds,
        minQty,
        // em % não existe "a cada N": a porcentagem já cresce com os itens
        each: (type === "FIXED" || buy) && v.each === "1",
        discountType: type,
        discountValue: value,
        payQty: type === "PAY" ? pay : null,
        minTotal: least,
        getSections,
        getProductIds,
        getQty,
        getKind: (buy && v.getKind) || ("PRICE" as const),
        tiers: read.tiers,
        maxOff,
        payWith: pays.length === 3 ? [] : pays,
        // na entrega grátis a entrega já é o tipo
        receive: (type === "DELIVERY" ? "" : v.receive) as DealReceive,
      };
    });

/* --------------------------------- situação -------------------------------- */

export type DealPlace = "LIVE" | "NEXT" | "PAUSED" | "OVER";
const NAMES = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** Terminou de vez: não vale agora nem volta outro dia */
export const dealOver = (d: Deal, now: Date, tz: StoreZone = DEFAULT_ZONE, hours?: string | null) => nextDealDay(d, now, tz) === null && !dealLive(d, now, tz, hours);

export function dealState(d: Deal, active: boolean, now: Date, tz: StoreZone = DEFAULT_ZONE, hours?: string | null): { key: DealPlace; label: string } {
  if (dealOver(d, now, tz, hours)) return { key: "OVER", label: "Terminou" };
  if (!active) return { key: "PAUSED", label: "Pausada" };
  const timed = d.from !== d.to;
  if (dealLive(d, now, tz, hours)) {
    if (!dealToday(d, { openingHours: hours ?? "", tz }, now)) return { key: "NEXT", label: "Loja fechada agora" };
    return { key: "LIVE", label: timed ? `No ar até ${d.to}` : "No ar hoje" };
  }
  const day = nextDealDay(d, now, tz)!;
  const today = slotDay(now, 0, tz);
  if (day === today) return { key: "NEXT", label: `Hoje às ${d.from}` };
  const when = day === addDays(today, 1) ? "amanhã" : `${NAMES[weekdayOf(day)]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
  return { key: "NEXT", label: `${d.days.length ? "Vale" : "Começa"} ${when}` };
}

const SAVED = {
  nova: "Promoção no ar! O desconto já entra sozinho na sacola.",
  marcada: "Promoção criada. Ela começa sozinha no dia.",
  criada: "Promoção criada. Ela aparece quando sua loja estiver no ar.",
  escondida: "Promoção criada, mas ainda não aparece para o cliente. Veja o motivo no cartão dela.",
  editada: "Promoção salva.",
  pausada: "Promoção salva. Ela continua pausada até você ligar.",
  apagada: "Promoção apagada.",
} as const;
export type DealSaved = keyof typeof SAVED;
export const dealSavedText = (key: unknown): string | null => (typeof key === "string" && Object.hasOwn(SAVED, key) ? SAVED[key as DealSaved] : null);

/* ------------------------------ itens e resumo ----------------------------- */

/** Item da loja que o cliente põe na sacola. `price`: o menor preço que ele paga hoje */
export type DealItem = { id: string; name: string; section: string; price: number; /** com o tamanho ou a escolha obrigatória mais cara, quando muda o preço */ top?: number; /** vendido por peso ou medida: não serve de exemplo de conta */ loose?: boolean; /** serviço por mês: não conta como unidade */ monthly?: boolean };

type Rule = Pick<Deal, "sections" | "productIds"> & { discountType?: string; minQty?: number; tiers?: Deal["tiers"] };
const itemLine = (i: DealItem) => ({ productId: i.id, section: i.section, measure: i.loose, monthly: i.monthly });
/** Itens que participam; em "leve e pague" e no preço especial, o vendido por peso ou medida fica de fora; por mês, em nenhuma que conte itens */
export const joining = <T extends DealItem>(d: Rule, items: readonly T[]): T[] => items.filter((i) => inDeal(d, itemLine(i)));

/** O que a sacola teria com `qty` deste item */
const bagOf = (item: DealItem, qty: number) => [{ productId: item.id, section: item.section, qty, lineTotal: item.price * qty }];
const xName = (qty: number, item: DealItem) => `${qty > 1 ? `${qty}x ` : ""}${item.name}`;

/**
 * "2x Pizza calabresa: de R$ 90,00 por R$ 85,00", com o item de preço do meio (ou, se ele não ganha nada, o mais caro).
 * Entrega grátis só tem exemplo com a taxa da loja em `fee`. null = ainda não dá para mostrar
 */
export function dealExample(d: Deal, items: readonly DealItem[], o: { fee?: number | null } = {}): string | null {
  if (d.discountType === "DELIVERY") {
    if (!o.fee || o.fee <= 0) return null;
    const free = `entrega de ${money(o.fee)} sai de graça`;
    return d.minTotal > 0 ? `Pedido de ${money(d.minTotal)}: a ${free}` : `A ${free}`;
  }
  const paid = joining(d, items).filter((i) => i.price > 0 && !i.loose && !i.monthly).sort((a, b) => a.price - b.price);
  if (d.discountType === "BUY") return buyExample(d, paid, taking(d, items));
  if (d.discountType === "TIERS") {
    const [first] = d.tiers;
    const item = paid[Math.floor(paid.length / 2)];
    if (!first || !item) return null;
    const qty = Math.max(first.by === "QTY" ? first.from : Math.ceil(first.from / item.price), Math.ceil(d.minTotal / item.price));
    const bag = bagOf(item, qty);
    const saves = qty <= DEAL_QTY_MAX * 2 ? dealSaves(d, bag) : 0;
    return saves > 0 ? `${xName(qty, item)}: de ${money(bag[0].lineTotal)} por ${money(bag[0].lineTotal - saves)}` : null;
  }
  for (const item of [paid[Math.floor(paid.length / 2)], paid[paid.length - 1]]) {
    if (!item) continue;
    // com pedido mínimo, a quantidade que chega nele
    const qty = Math.max(d.minQty, Math.ceil(d.minTotal / item.price));
    const bag = bagOf(item, qty);
    const saves = qty <= DEAL_QTY_MAX && !dealGap(d, bag).items ? dealSaves(d, bag) : 0;
    if (saves > 0) return `${qty}x ${item.name}: de ${money(bag[0].lineTotal)} por ${money(bag[0].lineTotal - saves)}`;
  }
  return null;
}

/** BUY: os itens que o cliente leva com vantagem, do mais barato ao mais caro */
export const taking = (d: Deal, items: readonly DealItem[]): DealItem[] =>
  items.filter((i) => i.price > 0 && inGift(d, itemLine(i))).sort((a, b) => a.price - b.price);

/** "Hambúrguer clássico + Suco de uva: de R$ 40,00 por R$ 32,99" */
function buyExample(d: Deal, paid: readonly DealItem[], gifts: readonly DealItem[]): string | null {
  const buy = paid[Math.floor(paid.length / 2)];
  if (!buy) return null;
  if (sameItems(d)) {
    const qty = Math.max(d.minQty + d.getQty, Math.ceil(d.minTotal / buy.price));
    const bag = bagOf(buy, qty);
    const saves = qty <= DEAL_QTY_MAX * 2 ? dealSaves(d, bag) : 0;
    return saves > 0 ? `${xName(qty, buy)}: de ${money(bag[0].lineTotal)} por ${money(bag[0].lineTotal - saves)}` : null;
  }
  // o do meio; se ele já custa menos que o preço da promoção, o mais caro. Nunca o mesmo item dos dois lados
  const other = gifts.filter((g) => g.id !== buy.id);
  for (const get of [other[Math.floor(other.length / 2)], other[other.length - 1]]) {
    if (!get) continue;
    const qty = Math.max(d.minQty, Math.ceil((d.minTotal - get.price * d.getQty) / buy.price));
    const bag = [...bagOf(buy, qty), ...bagOf(get, d.getQty)];
    const full = bag[0].lineTotal + bag[1].lineTotal;
    const saves = qty <= DEAL_QTY_MAX && buyPlan(d, bag).saves > 0 ? dealSaves(d, bag) : 0;
    if (saves > 0) return `${xName(qty, buy)} + ${xName(d.getQty, get)}: de ${money(full)} por ${money(full - saves)}`;
  }
  return null;
}

/** Por que a promoção de entrega grátis não serve para ninguém nesta loja */
export const NO_FEE: Record<CouponIdle, string> = {
  "sem-entrega": "Sua loja não faz entrega. Ninguém vai aproveitar essa promoção.",
  gratis: "Sua entrega já é grátis. Ninguém vai aproveitar essa promoção.",
  "a-combinar": "Sua taxa de entrega é combinada com o cliente. Cadastre a taxa para a promoção valer.",
};

/** A entrega da loja para o formulário: por que a entrega grátis não serviria (`idle`) e uma taxa de verdade para o exemplo (`fee`, a menor que ela cobra) */
export function dealDelivery(store: Parameters<typeof freeDeliveryIdle>[0]): { idle: CouponIdle | null; fee: number | null } {
  const idle = freeDeliveryIdle(store);
  const { min, max } = storeFeeRange(store);
  return { idle, fee: idle ? null : min || max };
}

/** Regra que pode ter sido um engano. Só avisa: a loja decide. `idle` vem de freeDeliveryIdle (coupon-utils) */
export function dealWarning(d: Deal, items: readonly DealItem[], o: { idle?: CouponIdle | null } = {}): string | null {
  const paid = joining(d, items).filter((i) => i.price > 0).sort((a, b) => a.price - b.price);
  const [cheap, dear] = [paid[0], paid[paid.length - 1]];
  if (byCount(d) && !cheap && joining({ sections: d.sections, productIds: d.productIds }, items).some((i) => i.monthly)) return "Itens por mês não entram em promoção que conta itens.";
  if (bySet(d) && !cheap && joining({ ...d, discountType: undefined }, items).some((i) => i.loose)) return "Itens vendidos por peso ou medida não entram nesse tipo de promoção.";
  switch (d.discountType) {
    case "PERCENT":
      return d.discountValue >= 100 ? "Com 100%, os itens da promoção saem de graça." : null;
    case "FIXED":
      return cheap && d.discountValue > cheap.price ? `O desconto é maior que o preço do item mais barato (${cheap.name}, ${money(cheap.price)}).` : null;
    case "PAY": {
      const free = d.minQty - (d.payQty ?? d.minQty);
      return free * 2 > d.minQty ? `De cada ${d.minQty} itens, ${free} saem de graça. Confira se é isso mesmo.` : null;
    }
    case "PRICE": {
      if (!cheap || d.discountValue <= 0) return null;
      const full = (i: DealItem) => i.price * d.minQty;
      // o preço cobre qualquer escolha obrigatória: a pizza grande sai pelo preço da pequena
      const sized = paid.filter((i) => i.top && i.top * d.minQty > d.discountValue).sort((a, b) => b.top! - a.top!)[0];
      if (sized) return `O preço vale para qualquer escolha do item: ${xName(d.minQty, sized)}, que vai até ${money(sized.top! * d.minQty)}, também sai por ${money(d.discountValue)}.`;
      if (full(dear) <= d.discountValue) return `Com esse preço ninguém ganha desconto: ${xName(d.minQty, dear)}, o item mais caro, já custa ${money(full(dear))}.`;
      if (d.discountValue * 2 < full(dear)) return `${xName(d.minQty, dear)} sai por menos da metade: de ${money(full(dear))} por ${money(d.discountValue)}.`;
      return full(cheap) <= d.discountValue ? `Nem todo item ganha desconto: ${xName(d.minQty, cheap)} já custa ${money(full(cheap))}.` : null;
    }
    case "DELIVERY":
      return o.idle ? NO_FEE[o.idle] : null;
    case "BUY": {
      const gifts = taking(d, items);
      const [low, high] = [gifts[0], gifts[gifts.length - 1]];
      if (!low) return items.some((i) => i.loose && (sameItems(d) ? inDeal(d, { productId: i.id, section: i.section }) : inDeal({ sections: d.getSections, productIds: d.getProductIds }, { productId: i.id, section: i.section }))) ? "Itens vendidos por peso ou medida não podem ser levados com desconto." : null;
      if (d.getKind === "PERCENT") return d.discountValue >= 100 ? "Com 100%, o item sai de graça." : null;
      if (d.getKind === "FIXED") return d.discountValue > low.price ? `O desconto é maior que o preço do item mais barato (${low.name}, ${money(low.price)}).` : null;
      if (d.getKind === "FREE") {
        if (sameItems(d)) return d.getQty > d.minQty ? `A cada ${d.minQty} que o cliente paga, ${d.getQty} saem de graça. Confira se é isso mesmo.` : null;
        return cheap && high.price > cheap.price * d.minQty ? `O brinde pode custar mais que a compra: ${high.name} é ${money(high.price)} e ${xName(d.minQty, cheap)}, ${money(cheap.price * d.minQty)}.` : null;
      }
      if (d.discountValue <= 0) return null;
      const price = reais(d.discountValue);
      if (!giftOff(d, high.price)) return `Com esse preço ninguém ganha desconto: ${high.name}, o item mais caro, já custa ${money(high.price)}.`;
      const sized = gifts.filter((i) => i.top && i.top > d.discountValue).sort((a, b) => b.top! - a.top!)[0];
      if (sized) return `O preço vale para qualquer escolha do item: ${sized.name}, que vai até ${money(sized.top!)}, também sai por ${price}.`;
      // um item bem mais caro no meio: a loja marcou a seção inteira sem querer
      if (high.price >= low.price * 2) return `Confira o que o cliente pode levar: ${high.name}, de ${money(high.price)}, também sai por ${price}.`;
      return giftOff(d, low.price) ? null : `Nem todo item ganha desconto: ${low.name} já custa ${money(low.price)}.`;
    }
    case "TIERS": {
      const top = d.tiers[d.tiers.length - 1];
      if (!top) return null;
      if (top.kind === "PERCENT") return top.value >= 100 ? "Com 100%, os itens da promoção saem de graça." : null;
      const spend = top.by === "MONEY" ? top.from : cheap ? cheap.price * top.from : 0;
      return spend && top.value * 2 > spend ? `Na última faixa o desconto passa da metade: ${money(top.value)} em ${money(spend)}.` : null;
    }
  }
}

const CLOSED_ON = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];

/** Dia escolhido em que a loja não abre: ninguém veria a promoção. `all`: não sobra dia nenhum; null = nada a avisar */
export function dealClosed(d: Pick<Deal, "days" | "startDay" | "endDay">, openingHours: string | null | undefined): { text: string; all: boolean } | null {
  const hours = parseHours(openingHours);
  // sem horário informado não dá para dizer; loja que nunca abre já tem o aviso dela
  if (!Object.keys(hours).length || neverOpens(hours)) return null;
  const shut = (weekday: number) => !hours[String(weekday)]?.length;
  if (!d.days.length) return d.startDay && d.startDay === d.endDay && shut(weekdayOf(d.startDay)) ? { text: "Sua loja não abre nesse dia. A promoção não vai aparecer.", all: true } : null;
  const off = [1, 2, 3, 4, 5, 6, 0].filter((w) => d.days.includes(w) && shut(w));
  if (!off.length) return null;
  const names = off.map((w) => CLOSED_ON[w]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0];
  return { text: `Sua loja não abre ${list}. ${names.length > 1 ? "Nesses dias" : "Nesse dia"} a promoção não aparece.`, all: off.length === d.days.length };
}
