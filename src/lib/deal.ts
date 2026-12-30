import { addDays, weekdayOf } from "./calendar-grid";
import { money } from "./format";
import { parseHours, zonedClock } from "./hours";
import { PERIOD_HOURS, parseSlot, periodOver, slotDay } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { normalize } from "./utils";
import { freeDeliveryName, type StoreKind } from "./verticals";
// só os tipos: a sacola usa este arquivo, e não o contrário
import type { FulfillmentMode, PaymentMethod } from "./cart";

/**
 * PERCENT e FIXED: desconto em % ou em R$. PAY: leve `minQty`, pague `payQty`. PRICE: cada conjunto de `minQty` itens
 * por `discountValue` centavos. DELIVERY: a taxa de entrega sai de graça. BUY: compre `minQty` e leve `getQty` com
 * vantagem (outro item por um preço, brinde, 2º com desconto). TIERS: quanto mais leva ou gasta, maior o desconto.
 */
export const DEAL_TYPES = ["PERCENT", "FIXED", "PAY", "PRICE", "DELIVERY", "BUY", "TIERS"] as const;
export type DealType = (typeof DEAL_TYPES)[number];
/** BUY: cada item levado sai por um preço, de graça, com % ou com R$ de desconto */
export const GET_KINDS = ["PRICE", "FREE", "PERCENT", "FIXED"] as const;
export type GetKind = (typeof GET_KINDS)[number];
export const GET_QTY_MAX = 5;
export const TIERS_MIN = 2;
export const TIERS_MAX = 4;
/** TIERS, uma faixa: `from` itens (QTY) ou centavos nos itens da promoção (MONEY); `value` em % ou centavos */
export type DealTier = { by: "QTY" | "MONEY"; from: number; kind: "PERCENT" | "FIXED"; value: number };
/** "" = tanto faz; PICKUP = só na retirada; DELIVERY = só na entrega */
export type DealReceive = "" | FulfillmentMode;

/**
 * Promoção do dia: a loja diz os dias, os itens, a quantidade e o desconto, e ele entra sozinho na
 * sacola (sem código). Regras puras, as mesmas na página da loja, na sacola e no servidor.
 * Não soma com cupom nem com o prêmio do cartão: quem decide é computeTotals (lib/cart.ts).
 */
export type Deal = {
  id: string;
  title: string;
  description: string;
  imageUrl: string | null;
  /** 0 = domingo … 6 = sábado; vazio = todos os dias entre startDay e endDay */
  days: number[];
  /** "AAAA-MM-DD"; null = sem começo ou sem fim. Só um dia: os dois iguais */
  startDay: string | null;
  endDay: string | null;
  /** "HH:MM"; from igual a to = o dia todo; to menor que from = passa da meia-noite */
  from: string;
  to: string;
  /** seções e produtos que participam; os dois vazios = a loja toda */
  sections: string[];
  productIds: string[];
  /** quantos itens da promoção a sacola precisa ter */
  minQty: number;
  /** FIXED e BUY: repete a cada `minQty` itens (false = uma vez por pedido) */
  each: boolean;
  discountType: DealType;
  /** % (PERCENT) ou centavos (FIXED; PRICE = o preço do conjunto); 0 em PAY, DELIVERY e TIERS. BUY: o que `getKind` diz (0 = brinde) */
  discountValue: number;
  /** PAY: quantos o cliente paga (1 <= payQty < minQty); null nos outros tipos */
  payQty: number | null;
  /** pedido mínimo em centavos, contado na sacola toda antes de descontos (0 = sem mínimo) */
  minTotal: number;
  /** BUY: seções e produtos que o cliente leva com vantagem; os dois vazios = os mesmos itens da compra ("2º item com 50% OFF") */
  getSections: string[];
  getProductIds: string[];
  /** BUY: quantos leva a cada compra (1 a 5) */
  getQty: number;
  getKind: GetKind;
  /** TIERS: de 2 a 4 faixas, da menor para a maior; vazio nos outros tipos (ou faixa estragada: não desconta nada) */
  tiers: DealTier[];
  /** teto em centavos do desconto em % (0 = sem teto) */
  maxOff: number;
  /** só com estas formas de pagamento; vazio = qualquer uma */
  payWith: PaymentMethod[];
  receive: DealReceive;
};
/** O que sobra vazio numa promoção simples: quem monta uma na mão espalha isto */
export const DEAL_PLAIN = { getSections: [], getProductIds: [], getQty: 1, getKind: "PRICE", tiers: [], maxOff: 0, payWith: [], receive: "" } satisfies Partial<Deal>;

/** Como a pessoa vai pagar e receber neste pedido; null = ainda não escolheu */
export type DealHow = { payment?: PaymentMethod | null; mode?: FulfillmentMode | null };
/** Nome de cada produto por id: com ele a frase diz "1 suco" no lugar de "1 item da lista" */
export type DealNames = ReadonlyMap<string, string>;
export const dealNames = (items: readonly { id: string; name: string }[]): DealNames => new Map(items.map((i) => [i.id, i.name]));

/** O que a promoção olha em cada linha da sacola */
export type DealLine = {
  productId: string;
  qty: number;
  lineTotal: number;
  section?: string | null;
  priceType?: string | null;
  /**
   * Centavos por unidade que vieram de adicional opcional (resolveLines, em lib/cart.ts). Em PAY e PRICE eles ficam fora:
   * nem saem de graça nem cabem no preço especial, senão a loja daria bacon e borda de presente. A escolha obrigatória
   * que faz o preço do item (tamanho, sabor, quantidade) conta como preço dele.
   */
  extras?: number;
  /** vendido por peso ou medida: não entra em PAY nem em PRICE ("1 unidade" não diz quanto é) */
  measure?: unknown;
  /** serviço por mês: não conta como unidade ("leve 3 pague 2" de 3 meses não existe) */
  monthly?: unknown;
};

/**
 * A taxa que uma promoção de entrega grátis pode tirar: centavos quando é entrega com taxa conhecida; 0 = não há o que
 * tirar (retirada ou já grátis); null = a combinar com a loja; undefined = ainda não dá para saber (falta escolher
 * entrega ou bairro). Só o número maior que zero desconta. Quem calcula é dealFee, em lib/cart.ts.
 */
export type DealFee = number | null | undefined;

/** promoções cadastradas por loja (ligadas ou não) */
export const MAX_DEALS = 20;
export const DEAL_QTY_MAX = 20;
/** PAY e PRICE contam unidade por unidade, pelo preço de cada uma */
export const bySet = (d: { discountType?: string }) => d.discountType === "PAY" || d.discountType === "PRICE";
/** Desconto em porcentagem: só nele o teto (`maxOff`) faz sentido */
export const inPercent = (d: Pick<Deal, "discountType" | "getKind" | "tiers">) =>
  d.discountType === "PERCENT" || (d.discountType === "BUY" && d.getKind === "PERCENT") || (d.discountType === "TIERS" && d.tiers.some((t) => t.kind === "PERCENT"));
/** BUY em que o cliente leva mais do mesmo que comprou */
export const sameItems = (d: Pick<Deal, "getSections" | "getProductIds">) => !d.getSections.length && !d.getProductIds.length;
const isType = (v: string): v is DealType => (DEAL_TYPES as readonly string[]).includes(v);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);

/** Lista de textos que não dá para ler inteira: vazia por engano, ela quereria dizer "a loja toda" ou "os mesmos itens" */
const torn = (v: unknown) => !Array.isArray(v) || strings(v).length !== v.length;

const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

const PAYS = ["PIX", "CARD", "CASH"] as const satisfies readonly PaymentMethod[];

/** As faixas em ordem; qualquer uma que não dá para ler, repetida ou de outra medida derruba todas: melhor sem desconto do que errado */
export function parseTiers(raw: unknown): DealTier[] {
  if (!Array.isArray(raw) || raw.length < TIERS_MIN || raw.length > TIERS_MAX) return [];
  const list = raw.flatMap((x): DealTier[] => {
    const t = (x ?? {}) as Record<string, unknown>;
    const { by, from, kind, value } = t;
    if ((by !== "QTY" && by !== "MONEY") || (kind !== "PERCENT" && kind !== "FIXED") || !whole(from) || !whole(value) || (kind === "PERCENT" && value > 100)) return [];
    return [{ by, from, kind, value }];
  });
  list.sort((a, b) => a.from - b.from);
  return list.length === raw.length && list.every((t, i) => t.by === list[0].by && (!i || t.from > list[i - 1].from)) ? list : [];
}

type Loose = "days" | "sections" | "productIds" | "discountType" | "getSections" | "getProductIds" | "getKind" | "tiers" | "payWith" | "receive";
/**
 * Linha do banco → promoção. Campo estragado vira vazio e nunca derruba a loja; se era ele que dizia o que participa, o
 * que se leva ou como se paga e recebe, a promoção para de descontar: melhor sem desconto do que com o errado
 */
export function parseDeal(r: Omit<Deal, Loose> & { [K in Loose]: K extends "discountType" | "getKind" | "receive" ? string : unknown }): Deal {
  const ok = TIME.test(r.from) && TIME.test(r.to);
  const minQty = Math.max(1, Math.trunc(r.minQty) || 1);
  const buy = r.discountType === "BUY";
  // jeito de levar que este código não conhece: não vira preço nem brinde, só deixa de descontar
  const known = !buy || (GET_KINDS as readonly string[]).includes(r.getKind);
  const payWith = parsePayWith(r.payWith);
  const broken =
    torn(r.sections) || torn(r.productIds) || (buy && (torn(r.getSections) || torn(r.getProductIds))) ||
    // sem o campo é linha guardada antes de ele existir: não tem condição
    (r.payWith !== undefined && (!Array.isArray(r.payWith) || (r.payWith.length > 0 && !payWith.length))) || !["", "PICKUP", "DELIVERY"].includes(r.receive ?? "");
  const deal: Deal = {
    id: r.id,
    title: r.title,
    description: r.description,
    imageUrl: r.imageUrl,
    days: [...new Set(Array.isArray(r.days) ? r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [])].sort((a, b) => a - b),
    startDay: r.startDay && DAY.test(r.startDay) ? r.startDay : null,
    endDay: r.endDay && DAY.test(r.endDay) ? r.endDay : null,
    from: ok ? r.from : "00:00",
    to: ok ? r.to : "00:00",
    sections: strings(r.sections),
    productIds: strings(r.productIds),
    minQty,
    each: r.each,
    discountType: isType(r.discountType) ? r.discountType : "FIXED",
    // tipo que este código não conhece: o número não é um desconto em reais
    discountValue: isType(r.discountType) && known && !(buy && r.getKind === "FREE") ? Math.max(0, r.discountValue) : 0,
    payQty: r.discountType === "PAY" && r.payQty !== null && Number.isInteger(r.payQty) && r.payQty >= 1 && r.payQty < minQty ? r.payQty : null,
    minTotal: Math.max(0, Math.trunc(r.minTotal) || 0),
    getSections: buy ? strings(r.getSections) : [],
    getProductIds: buy ? strings(r.getProductIds) : [],
    getQty: buy ? Math.min(GET_QTY_MAX, Math.max(1, Math.trunc(r.getQty) || 1)) : 1,
    getKind: buy && known ? (r.getKind as GetKind) : "PRICE",
    tiers: r.discountType === "TIERS" ? parseTiers(r.tiers) : [],
    maxOff: 0,
    payWith,
    receive: r.receive === "PICKUP" || r.receive === "DELIVERY" ? r.receive : "",
  };
  if (broken) Object.assign(deal, { discountType: deal.discountType === "DELIVERY" ? "FIXED" : deal.discountType, discountValue: 0, payQty: null, getKind: "PRICE", tiers: [] });
  if (inPercent(deal)) deal.maxOff = Math.max(0, Math.trunc(r.maxOff) || 0);
  return deal;
}

/** Tem um desconto de verdade? Tipo desconhecido, faixa estragada ou valor zerado não aparecem para o cliente */
export function dealWorks(d: Deal): boolean {
  if (d.discountType === "DELIVERY") return d.receive !== "PICKUP";
  if (d.discountType === "PAY") return d.payQty !== null;
  if (d.discountType === "TIERS") return d.tiers.length > 0;
  return d.discountValue > 0 || (d.discountType === "BUY" && d.getKind === "FREE");
}

/* ------------------------------ pagar e receber ----------------------------- */

/** As formas de pagamento da promoção, lidas do banco; vazio = qualquer uma */
export const parsePayWith = (v: unknown): PaymentMethod[] => PAYS.filter((p) => strings(v).includes(p));
/** O que da forma de pagar e de receber ainda não bate com a promoção (vazio = nada; `how` ausente = não confere) */
export function dealAsks(d: Pick<Deal, "payWith" | "receive">, how?: DealHow): ("payment" | "receive")[] {
  if (!how) return [];
  return [
    ...(d.payWith.length && !(how.payment && d.payWith.includes(how.payment)) ? (["payment"] as const) : []),
    ...(d.receive && how.mode !== d.receive ? (["receive"] as const) : []),
  ];
}
/** A loja ainda oferece o que a promoção pede? (tirou o Pix, parou de entregar: ninguém conseguiria usar) */
export const dealReach = (d: Pick<Deal, "payWith" | "receive">, s: { payments: readonly PaymentMethod[]; deliveryAvailable: boolean; pickupAvailable: boolean }): boolean =>
  (!d.payWith.length || d.payWith.some((p) => s.payments.includes(p))) && (!d.receive || (d.receive === "DELIVERY" ? s.deliveryAvailable : s.pickupAvailable));

/* --------------------------------- quando --------------------------------- */

const onDay = (d: Deal, day: string) =>
  (!d.startDay || day >= d.startDay) && (!d.endDay || day <= d.endDay) && (d.days.length ? d.days.includes(weekdayOf(day)) : Boolean(d.startDay || d.endDay));

/** Até que minuto (contado do dia anterior) a loja ficou aberta de madrugada: 00:30 = 1470; null = não passou da meia-noite */
function lateClose(openingHours: string | null | undefined, weekday: number): number | null {
  const ends = (parseHours(openingHours)[String(weekday)] ?? []).filter(([a, b]) => TIME.test(a) && TIME.test(b) && min(b) <= min(a) && min(b) > 0).map(([, b]) => 1440 + min(b));
  return ends.length ? Math.max(...ends) : null;
}

/**
 * Vale neste momento, no relógio da loja? Quem fecha depois da meia-noite termina o dia quando fecha:
 * a promoção de sábado ainda vale à 00:15 de domingo se a loja que abriu no sábado segue aberta.
 */
export const dealLive = (d: Deal, at: Date, tz: StoreZone = DEFAULT_ZONE, openingHours?: string | null): boolean => liveAt(d, slotDay(at, 0, tz), zonedClock(at, tz).minutes, openingHours);

/** O mesmo, já no relógio da loja: o dia ("AAAA-MM-DD") e os minutos dele */
function liveAt(d: Deal, day: string, minutes: number, openingHours?: string | null): boolean {
  const before = addDays(day, -1);
  const [a, b] = [min(d.from), min(d.to)];
  const allDay = a === b;
  const end = allDay ? 1440 : b > a ? b : b + 1440;
  const start = allDay ? 0 : a;
  if (onDay(d, day) && minutes >= start && minutes < end) return true;
  if (!onDay(d, before)) return false;
  const late = minutes + 1440;
  const close = allDay ? lateClose(openingHours, weekdayOf(before)) : end;
  return close !== null && late >= start && late < close;
}

/** O momento que vale para o pedido: a hora marcada, o dia preferido (serviço) ou agora */
export function dealMoment(slot: string | null | undefined, now: Date, tz: StoreZone = DEFAULT_ZONE): Date {
  const s = parseSlot(slot);
  if (!s) return now;
  return s.time ? slotInstant(slot, tz)! : slotDay(now, 0, tz) === s.day ? now : slotInstant(`${s.day}|12:00`, tz)!;
}

/**
 * Vale para o pedido marcado neste horário? É a regra da sacola, do envio e da troca de horário. Atendimento por período
 * não tem hora certa: vale quando a faixa da promoção cruza a do período escolhido (hoje, só o que ainda resta dele).
 */
export function dealLiveFor(d: Deal, slot: string | null | undefined, now: Date, tz: StoreZone = DEFAULT_ZONE, openingHours?: string | null): boolean {
  const s = parseSlot(slot);
  // a hora marcada já é a do relógio da loja. A lista de remarcar confere milhares delas: não passa pelo fuso
  if (s?.time) return liveAt(d, s.day, min(s.time), openingHours);
  if (!s?.period || periodOver(s.day, s.period, now, tz)) return dealLive(d, dealMoment(slot, now, tz), tz, openingHours);
  if (!onDay(d, s.day)) return false;
  const [open, close] = PERIOD_HOURS[s.period].map((h) => h * 60);
  const start = s.day === slotDay(now, 0, tz) ? Math.max(open, zonedClock(now, tz).minutes) : open;
  const [a, b] = [min(d.from), min(d.to)];
  // o dia todo, ou até depois da meia-noite: neste dia vai até o fim
  return a === b || (a < close && (b > a ? b : 1440) > start);
}

/** O próximo dia em que ela vale, contando hoje ("AAAA-MM-DD"); null = acabou */
export function nextDealDay(d: Deal, now: Date, tz: StoreZone = DEFAULT_ZONE): string | null {
  const today = slotDay(now, 0, tz);
  const first = d.startDay && d.startDay > today ? d.startDay : today;
  // 7 = o mesmo dia da outra semana, quando o horário de hoje já passou
  for (let i = 0; i <= 7; i++) {
    const day = addDays(first, i);
    if (!onDay(d, day)) continue;
    // o horário de hoje já passou: fica para o próximo dia
    if (day === today && d.from !== d.to && min(d.to) > min(d.from) && zonedClock(now, tz).minutes >= min(d.to)) continue;
    return day;
  }
  return null;
}

/* ------------------------------ quanto desconta ----------------------------- */

const key = (s: string | null | undefined) => normalize((s ?? "").trim());

type Scope = Pick<Deal, "sections" | "productIds">;
type Item = Pick<DealLine, "productId" | "section" | "priceType" | "measure" | "monthly">;
const listed = (d: Scope, l: Item) =>
  (!d.sections.length && !d.productIds.length) || d.productIds.includes(l.productId) || (Boolean(l.section?.trim()) && d.sections.some((s) => key(s) === key(l.section)));

/** A regra conta itens? "Leve 3 pague 2", "cada um por R$ X", "compre e leve", "a partir de 2 itens" e faixa por quantidade */
export const byCount = (d: { discountType?: string; minQty?: number; tiers?: readonly DealTier[] }) =>
  bySet(d) || d.discountType === "BUY" || (d.minQty ?? 1) > 1 || (d.discountType === "TIERS" && (d.tiers ?? []).some((t) => t.by === "QTY"));

/** O item participa? Em BUY, é o que o cliente compra (o que ele leva está em inGift). Sob orçamento não tem preço para descontar; por peso ou medida não entra em PAY nem em PRICE, e por mês não entra em nada que conte itens */
export function inDeal(d: Scope & { discountType?: string; minQty?: number; tiers?: readonly DealTier[] }, l: Item): boolean {
  return l.priceType !== "QUOTE" && !(l.measure && bySet(d)) && !(l.monthly && byCount(d)) && listed(d, l);
}

/** BUY: o item pode ser levado com vantagem? Por peso, medida ou sob orçamento, nunca */
export function inGift(d: Scope & Pick<Deal, "discountType" | "getSections" | "getProductIds">, l: Item): boolean {
  if (d.discountType !== "BUY" || l.priceType === "QUOTE" || l.measure || l.monthly) return false;
  return listed(sameItems(d) ? d : { sections: d.getSections, productIds: d.getProductIds }, l);
}

/** A loja tem o que a promoção pede? Em BUY, algo para comprar e algo para levar */
export const dealHasItems = (d: Deal, items: readonly { id: string; section: string; priceType?: string | null; measure?: unknown; monthly?: unknown }[]): boolean => {
  const some = (hit: (l: Item) => boolean) => items.some((p) => hit({ productId: p.id, section: p.section, priceType: p.priceType as DealLine["priceType"], measure: p.measure, monthly: p.monthly }));
  return some((l) => inDeal(d, l)) && (d.discountType !== "BUY" || some((l) => inGift(d, l)));
};

/** Quanto sai de uma unidade de `price` centavos levada com vantagem. Já mais barata que o preço da promoção: nada, ela não encarece */
export function giftOff(d: Pick<Deal, "discountType" | "getKind" | "discountValue">, price: number): number {
  if (d.discountType !== "BUY" || price <= 0) return 0;
  const v = d.discountValue;
  switch (d.getKind) {
    case "FREE":
      return price;
    case "PRICE":
      return v > 0 ? Math.max(0, price - v) : 0;
    case "PERCENT":
      return Math.round((price * Math.min(100, v)) / 100);
    case "FIXED":
      return Math.min(price, v);
  }
}

/** Preço de uma unidade sem os adicionais opcionais */
const basePrice = (l: DealLine) => (l.qty > 0 ? Math.max(0, Math.round(l.lineTotal / l.qty) - (l.extras ?? 0)) : 0);
/** As linhas que contam. Item grátis não completa a quantidade (em PAY, PRICE e BUY, nem o que só cobra os adicionais) */
const mineOf = (d: Deal, lines: readonly DealLine[]) => lines.filter((l) => (bySet(d) || d.discountType === "BUY" ? basePrice(l) : l.lineTotal) > 0 && inDeal(d, l));

/** Quantos itens da sacola contam e quanto somam */
export function counted(d: Deal, lines: readonly DealLine[]) {
  const mine = mineOf(d, lines);
  return { qty: mine.reduce((n, l) => n + l.qty, 0), value: mine.reduce((n, l) => n + l.lineTotal, 0) };
}

const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);

/* ------------------------------- compre e leve ------------------------------ */

export type BuyPlan = {
  /** centavos que saem, já com o teto */
  saves: number;
  /** itens da compra que ainda faltam para valer uma vez */
  missingBuy: number;
  /** itens que ainda dá para levar com vantagem nesta sacola (0 = já levou tudo, ou a compra não foi feita) */
  open: number;
  /** quantos já saem com vantagem */
  taken: number;
  /** por linha da sacola (a posição em `lines`): quantas unidades saem com vantagem e quantos centavos saem delas */
  gifts: { line: number; qty: number; off: number }[];
};

/**
 * Compre e leve: que unidades são a compra e quais são o que se leva. A mesma unidade nunca conta duas vezes. Quando os
 * dois conjuntos se cruzam, as mais caras são a compra: anda-se da mais cara para a mais barata e, a cada `minQty`
 * compradas, as `getQty` seguintes saem com vantagem (igual ao leve e pague: uma água a mais não troca a pizza com
 * desconto pela água). Entre as que só servem para levar, entram as de maior desconto. Pôr mais um item nunca piora.
 */
export function buyPlan(d: Deal, lines: readonly DealLine[]): BuyPlan {
  type Unit = { line: number; off: number; price: number };
  const both: Unit[] = [];
  const only: Unit[] = [];
  /** unidades que só servem de compra */
  let buys = 0;
  lines.forEach((l, line) => {
    const price = basePrice(l);
    if (price <= 0 || l.qty <= 0) return;
    const [buy, get] = [inDeal(d, l), inGift(d, l)];
    if (!get) buys += buy ? l.qty : 0;
    else for (let i = 0; i < l.qty; i++) (buy ? both : only).push({ line, price, off: giftOff(d, price) });
  });
  const dear = (a: Unit, b: Unit) => b.price - a.price;
  both.sort(dear);
  only.sort(dear);
  const need = Math.max(1, d.minQty);
  const sets = (bought: number) => (d.each ? Math.floor(bought / need) : Math.min(1, Math.floor(bought / need)));

  // dos que servem para os dois lados, os que podem ser levados: cada um com a compra dele já feita antes
  const early: Unit[] = [];
  let bought = buys;
  for (const u of both) {
    if (u.off > 0 && early.length < sets(bought) * d.getQty) early.push(u);
    else bought++;
  }
  // levar um deles tira uma unidade da compra: testa quantos valem a pena (0 = todos ficam de compra)
  let best = { off: -1, early: 0, only: 0, sets: 0 };
  let front = 0;
  const alone = [0];
  for (const u of only) alone.push(alone[alone.length - 1] + u.off);
  for (let y = 0; y <= early.length; y++) {
    if (y) front += early[y - 1].off;
    const n = sets(buys + both.length - y);
    const slots = n * d.getQty - y;
    if (slots < 0) continue;
    const x = Math.min(slots, only.length);
    const off = front + alone[x];
    if (off > best.off) best = { off, early: y, only: x, sets: n };
  }
  const picks = [...early.slice(0, best.early), ...only.slice(0, best.only)].filter((u) => u.off > 0);
  const total = buys + both.length;
  const taken = picks.length;
  // o que ainda cabe: nos mesmos itens, a próxima unidade precisa ser uma levada, e não a compra seguinte
  const open = Math.max(0, best.sets * d.getQty - taken);
  const cap = d.maxOff > 0 && inPercent(d) ? d.maxOff : Infinity;
  const gifts: BuyPlan["gifts"] = [];
  let left = cap;
  for (const u of picks) {
    const off = Math.min(left, u.off);
    left -= off;
    const g = gifts.find((x) => x.line === u.line);
    if (g) {
      g.qty++;
      g.off += off;
    } else gifts.push({ line: u.line, qty: 1, off });
  }
  return { saves: Math.min(cap, Math.max(0, best.off)), missingBuy: Math.max(0, need - total), open, taken, gifts };
}

/* ----------------------------------- faixas ---------------------------------- */

const tierOff = (d: Pick<Deal, "maxOff">, t: DealTier, value: number) =>
  t.kind === "FIXED" ? Math.min(value, t.value) : Math.min(value, Math.round((value * t.value) / 100), d.maxOff > 0 ? d.maxOff : Infinity);

/** Faixas: a que vale nesta sacola, quanto tira, e a próxima com o que falta para ela (itens ou centavos) */
export function tierNow(d: Deal, lines: readonly DealLine[]): { tier: DealTier | null; saves: number; next: { tier: DealTier; items: number; money: number } | null } {
  const { qty, value } = counted(d, lines);
  const have = (t: DealTier) => (t.by === "QTY" ? qty : value);
  let tier: DealTier | null = null;
  let saves = 0;
  // a maior alcançada; misturando % e R$, a que tira mais, para levar mais nunca sair pior
  for (const t of d.tiers) if (have(t) >= t.from && tierOff(d, t, value) >= saves) [tier, saves] = [t, tierOff(d, t, value)];
  const up = d.tiers.find((t) => have(t) < t.from);
  if (!up) return { tier, saves, next: null };
  const short = up.from - have(up);
  // com o que falta na sacola, ela tiraria mais do que já sai? (o teto pode ter chegado)
  const later = value + (up.by === "MONEY" ? short : qty ? Math.round((value * short) / qty) : 0);
  if (value > 0 && tierOff(d, up, later) <= saves) return { tier, saves, next: null };
  return { tier, saves, next: { tier: up, items: up.by === "QTY" ? short : 0, money: up.by === "MONEY" ? short : 0 } };
}

/* ------------------------------------ conta ----------------------------------- */

/**
 * O que falta para a regra valer: itens da promoção e centavos (os dois 0 = nada falta). Em BUY, `gift`: a compra está
 * feita e faltam estes itens para levar; nos mesmos itens, a compra e o que se leva contam juntos em `items`.
 */
export function dealGap(d: Deal, lines: readonly DealLine[]): { items: number; money: number; gift?: number } {
  const total = lines.reduce((n, l) => n + l.lineTotal, 0);
  const money = Math.max(0, d.minTotal - total);
  if (d.discountType === "BUY") {
    const plan = buyPlan(d, lines);
    if (plan.taken) return { items: 0, money, gift: 0 };
    // falta a compra e, sendo os mesmos itens, também o que se leva
    if (plan.missingBuy) return { items: plan.missingBuy + (sameItems(d) ? 1 : 0), money, gift: 0 };
    return { items: 0, money, gift: plan.open };
  }
  if (d.discountType === "TIERS") {
    const { tier, next } = tierNow(d, lines);
    return tier || !next ? { items: 0, money } : { items: next.items, money: Math.max(money, next.money) };
  }
  return { items: Math.max(0, d.minQty - counted(d, lines).qty), money };
}

/** Preço de cada unidade que participa, da mais cara para a mais barata */
const unitsOf = (d: Deal, lines: readonly DealLine[]) => mineOf(d, lines).flatMap((l) => Array<number>(l.qty).fill(basePrice(l))).sort((a, b) => b - a);

/**
 * Centavos que a promoção tira desta sacola (0 = ainda não vale). `fee`: a taxa que a entrega grátis pode tirar.
 * `how`: como vai pagar e receber; quem ainda não escolheu não ganha o que depende disso. Sem `how` (o exemplo do
 * painel, a dica do que falta) essas condições não são conferidas: para cobrar, passe sempre.
 */
export function dealSaves(d: Deal, lines: readonly DealLine[], fee?: DealFee, how?: DealHow): number {
  if (dealAsks(d, how).length) return 0;
  if (d.minTotal > 0 && lines.reduce((n, l) => n + l.lineTotal, 0) < d.minTotal) return 0;
  if (d.discountType === "BUY") return buyPlan(d, lines).saves;
  if (d.discountType === "TIERS") return tierNow(d, lines).saves;
  const { qty, value } = counted(d, lines);
  if (qty < d.minQty) return 0;
  const upTo = (off: number) => Math.max(0, Math.min(value, off));
  switch (d.discountType) {
    case "PERCENT":
      return Math.min(upTo(Math.round((value * Math.min(100, d.discountValue)) / 100)), d.maxOff > 0 ? d.maxOff : Infinity);
    case "FIXED":
      return upTo(d.discountValue * (d.each ? Math.floor(qty / d.minQty) : 1));
    case "PAY": {
      // sem um "pague" de verdade, nada sai de graça
      if (!d.payQty || d.payQty >= d.minQty) return 0;
      // cada conjunto junta os mais caros que sobraram e dá de graça os mais baratos dele. Se fossem os mais baratos da
      // sacola toda, uma água a mais trocaria a pizza grátis por uma água grátis e o pedido encareceria
      const pay = d.payQty;
      const sets = Math.floor(qty / d.minQty) * d.minQty;
      return upTo(sum(unitsOf(d, lines).filter((_, i) => i < sets && i % d.minQty >= pay)));
    }
    case "PRICE": {
      if (d.discountValue <= 0) return 0;
      // juntar os mais caros primeiro é o melhor para o cliente; o conjunto que já sai por menos fica no preço dele
      const units = unitsOf(d, lines);
      let off = 0;
      for (let i = 0; i + d.minQty <= units.length; i += d.minQty) off += Math.max(0, sum(units.slice(i, i + d.minQty)) - d.discountValue);
      return upTo(off);
    }
    case "DELIVERY":
      return Math.max(0, fee ?? 0);
  }
}

/** Com mais de uma valendo, entra a que desconta mais (não somam); a entrega grátis conta pela taxa que tira */
export function bestDeal(deals: readonly Deal[], lines: readonly DealLine[], fee?: DealFee, how?: DealHow): { deal: Deal; saves: number } | null {
  let best: { deal: Deal; saves: number } | null = null;
  for (const deal of deals) {
    const saves = dealSaves(deal, lines, fee, how);
    if (saves > (best?.saves ?? 0)) best = { deal, saves };
  }
  return best;
}

export type DealAsk = { deal: Deal; saves: number; asks: ("payment" | "receive")[] };
/** A promoção que daria mais que `over` centavos se a pessoa pagasse ou recebesse do jeito dela (null = nenhuma) */
export function askDeal(deals: readonly Deal[], lines: readonly DealLine[], fee: DealFee, how: DealHow, over = 0): DealAsk | null {
  let best: DealAsk | null = null;
  for (const deal of deals) {
    const asks = dealAsks(deal, how);
    if (!asks.length) continue;
    const saves = dealSaves(deal, lines, fee);
    if (saves > (best?.saves ?? over)) best = { deal, saves, asks };
  }
  return best;
}

/* ---------------------------------- textos ---------------------------------- */

/** O que a frase curta da oferta precisa saber */
export type DealOffer = Pick<Deal, "discountType" | "discountValue" | "minQty" | "payQty" | "getSections" | "getProductIds" | "getQty" | "getKind" | "tiers" | "maxOff" | "each">;
/** O que a regra inteira precisa saber */
export type DealTerms = DealOffer & Pick<Deal, "sections" | "productIds" | "minTotal" | "payWith" | "receive">;
/** "R$ 5", "R$ 12,50" */
export const reais = (cents: number) => money(cents).replace(",00", "").replace(/\u00a0/g, " ");
const either = (list: readonly string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} ou ${list[list.length - 1]}` : (list[0] ?? ""));
const both = (list: readonly string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}` : (list[0] ?? ""));

const PAY_NAME: Record<PaymentMethod, string> = { PIX: "Pix", CARD: "cartão", CASH: "dinheiro" };
const payText = (d: Pick<Deal, "payWith">) => (d.payWith.length ? `no ${either(d.payWith.map((p) => PAY_NAME[p]))}` : "");
const receiveText = (d: Pick<Deal, "receive">, kind?: StoreKind) =>
  !d.receive ? "" : kind === "service" ? (d.receive === "PICKUP" ? "no local" : "no seu endereço") : d.receive === "PICKUP" ? "na retirada" : "na entrega";
/** "no Pix", "na retirada", "no Pix ou dinheiro e na retirada" (vazio = sem condição). Entrega grátis já diz que é entrega */
export const dealCond = (d: Pick<Deal, "payWith" | "receive"> & { discountType?: string }, kind?: StoreKind): string =>
  [payText(d), d.discountType === "DELIVERY" && d.receive === "DELIVERY" ? "" : receiveText(d, kind)].filter(Boolean).join(" e ");
const condText = (d: Parameters<typeof dealCond>[0], kind?: StoreKind) => (dealCond(d, kind) ? ` ${dealCond(d, kind)}` : "");

const capText = (d: Pick<Deal, "maxOff">) => (d.maxOff > 0 ? ` até ${reais(d.maxOff)}` : "");
const tierValue = (t: Pick<DealTier, "kind" | "value">) => (t.kind === "PERCENT" ? `${t.value}% OFF` : `${reais(t.value)} OFF`);
/** BUY: a vantagem de cada item levado: "por R$ 2,99", "grátis", "com 50% OFF", "com R$ 5 OFF" */
const getValue = (d: DealOffer) =>
  d.getKind === "FREE" ? "grátis" : d.getKind === "PRICE" ? `por ${reais(d.discountValue)}` : d.getKind === "PERCENT" ? `com ${d.discountValue}% OFF${capText(d)}` : `com ${reais(d.discountValue)} OFF`;

/** ...com "cada" quando se leva mais de um: "2 sucos por R$ 2,99 cada" */
export const getEach = (d: DealOffer, n: number): string => `${getValue(d)}${n > 1 && d.getKind === "PRICE" ? " cada" : ""}`;

/** O que se ganha, curto: "R$ 5 OFF", "20% OFF até R$ 15", "Leve 3, pague 2", "2 por R$ 70", "Entrega grátis", "2º item com 50% OFF", "Compre e leve por R$ 2,99", "Até 15% OFF" */
export function dealValue(d: DealOffer, kind?: StoreKind): string {
  switch (d.discountType) {
    case "PERCENT":
      return `${d.discountValue}% OFF${capText(d)}`;
    case "FIXED":
      return `${reais(d.discountValue)} OFF`;
    case "PAY":
      return `Leve ${d.minQty}, pague ${d.payQty ?? d.minQty}`;
    case "PRICE":
      return d.minQty > 1 ? `${d.minQty} por ${reais(d.discountValue)}` : `Por ${reais(d.discountValue)}`;
    case "DELIVERY":
      return freeDeliveryName(kind);
    case "BUY":
      if (!sameItems(d)) return d.getKind === "FREE" ? "Compre e ganhe brinde" : `Compre e leve ${getValue(d)}`;
      if (d.getKind === "FREE") return `Leve ${d.minQty + d.getQty}, pague ${d.minQty}`;
      return d.getQty === 1 ? `${d.minQty + 1}º item ${getValue(d)}` : `Compre ${d.minQty} e leve mais ${d.getQty} ${getValue(d)}`;
    case "TIERS": {
      const top = d.tiers[d.tiers.length - 1];
      return top ? `Até ${tierValue(top)}` : "";
    }
  }
}

/** A oferta em duas linhas, para o quadro sem foto: "R$ 5" + "OFF", "Leve 3" + "pague 2", "R$ 70" + "por 2 itens", "R$ 2,99" + "leve junto" */
export function dealTile(d: DealOffer, kind?: StoreKind): { big: string; small: string } {
  if (d.discountType === "PAY") return { big: `Leve ${d.minQty}`, small: `pague ${d.payQty ?? d.minQty}` };
  if (d.discountType === "PRICE") return { big: reais(d.discountValue), small: d.minQty > 1 ? `por ${d.minQty} itens` : "cada item" };
  if (d.discountType === "BUY") {
    const same = sameItems(d);
    if (d.getKind === "FREE") return same ? { big: `Leve ${d.minQty + d.getQty}`, small: `pague ${d.minQty}` } : { big: "Brinde", small: "na compra" };
    const where = same ? (d.getQty === 1 ? `no ${d.minQty + 1}º item` : "nos próximos") : "leve junto";
    if (d.getKind === "PRICE") return { big: reais(d.discountValue), small: where };
    return { big: d.getKind === "PERCENT" ? `${d.discountValue}%` : reais(d.discountValue), small: same ? `OFF ${where}` : "OFF, leve junto" };
  }
  if (d.discountType === "TIERS") {
    const top = d.tiers[d.tiers.length - 1];
    return { big: top ? `Até ${tierValue(top).replace(" OFF", "")}` : "", small: "OFF" };
  }
  if (d.discountType === "PERCENT") return { big: `${d.discountValue}%`, small: `OFF${capText(d)}` };
  const [big, small] = d.discountType === "DELIVERY" ? freeDeliveryName(kind).split(" ") : [dealValue(d).replace(" OFF", ""), "OFF"];
  return { big, small };
}

/** "Faltam R$ 8" */
export const missingMoneyText = (cents: number) => `${cents < 200 ? "Falta" : "Faltam"} ${reais(cents)}`;

/* os nomes dos itens */

const TINY = new Set("a o as os e de da do das dos com em no na para".split(" "));
/** O que os nomes têm em comum: "Suco de uva 500 ml" e "Suco de laranja 500 ml" = "suco 500 ml"; "" = nada */
export function commonName(names: readonly string[]): string {
  // "500 ml" e "500ml" são uma palavra só, e a mesma
  const all = names.map((n) => n.match(/\(?\d+(?:[.,]\d+)?\s*(?:ml|l|kg|g)\b\)?|\S+/gi) ?? []);
  const word = (w: string | undefined) => key(w).replace(/(\d) /g, "$1");
  const [first] = all;
  if (!first?.length) return "";
  const eq = (at: (w: string[]) => string | undefined) => all.every((w) => at(w) !== undefined && word(at(w)) === word(at(first)));
  let head = 0;
  while (head < first.length && eq((w) => w[head])) head++;
  // "Suco de" sozinho não é nome
  while (head > 0 && TINY.has(key(first[head - 1]))) head--;
  if (!head || /^[\d(]/.test(first[0])) return "";
  // o tamanho, no fim do nome, quando é o mesmo em todos: "500 ml", "2L"
  let tail = 0;
  while (tail < first.length - head && eq((w) => (w.length - tail > head ? w[w.length - 1 - tail] : undefined))) tail++;
  const end = first.slice(first.length - tail);
  const size = end.findIndex((w) => /^\(?\d/.test(w));
  const words = [...first.slice(0, head), ...(head < first.length && size >= 0 ? end.slice(size) : [])];
  // CAIXA ALTA grita no meio da frase; sigla e marca continuam como a loja escreveu
  if (words[0].length > 3 || words[0] !== words[0].toUpperCase()) words[0] = words[0].charAt(0).toLowerCase() + words[0].slice(1);
  return words.join(" ").slice(0, 40).trim();
}
/** Até 2 itens pelo nome; mais que isso, o que eles têm em comum. "" = não dá para dizer */
function itemsName(ids: readonly string[], names?: DealNames): string {
  const known = ids.flatMap((id) => names?.get(id) ?? []);
  if (!known.length || (known.length < ids.length && ids.length <= 2)) return "";
  const shared = commonName(known);
  if (shared) return shared;
  return ids.length <= 2 ? either(known.map((n) => n.trim())) : "";
}

/** "Pizza", "Pizza e Bebidas", "" = itens escolhidos (null = loja toda) */
const scopeName = (d: Pick<Deal, "sections" | "productIds">) =>
  !d.sections.length && !d.productIds.length ? null : d.productIds.length || d.sections.length > 2 ? "" : d.sections.join(" e ");

/** "2 de Hambúrgueres", "1 suco 500 ml", "1 item", "2 itens da lista" */
function countOf(n: number, d: Scope, names?: DealNames): string {
  const scope = scopeName(d);
  if (scope) return `${n} de ${d.sections.join(" ou ")}`;
  const named = scope === null ? "" : d.sections.length ? "" : itemsName(d.productIds, names);
  // com o nome no singular, "2 pizza" ficaria errado
  if (named) return n === 1 ? `1 ${named}` : `${n} de ${named}`;
  return `${n} ${n > 1 ? "itens" : "item"}${scope === null ? "" : " da lista"}`;
}
/** BUY: o que se compra e o que se leva, com a quantidade */
export const buyText = (d: DealTerms, names?: DealNames) => countOf(d.minQty, d, names);
export const getText = (d: DealTerms, names?: DealNames, n = d.getQty) => (sameItems(d) ? countOf(n, d, names) : countOf(n, { sections: d.getSections, productIds: d.getProductIds }, names));

/** Para completar "Falta 1 para …": "ganhar R$ 5 OFF", "levar 3 e pagar 2", "levar 2 por R$ 70", "a entrega grátis", "levar 1 suco por R$ 2,99". `tier`: a faixa que falta alcançar */
export function dealGoal(d: DealTerms, kind?: StoreKind, names?: DealNames, tier?: DealTier): string {
  return goalText(d, kind, names, tier) + condText(d, kind);
}
function goalText(d: DealTerms, kind?: StoreKind, names?: DealNames, tier?: DealTier): string {
  if (d.discountType === "PAY") return `levar ${d.minQty} e pagar ${d.payQty ?? d.minQty}`;
  if (d.discountType === "PRICE") return d.minQty > 1 ? `levar ${d.minQty} por ${reais(d.discountValue)}` : `pagar ${reais(d.discountValue)} em cada item`;
  if (d.discountType === "DELIVERY") return `${kind === "service" ? "o" : "a"} ${freeDeliveryName(kind).toLowerCase()}`;
  if (d.discountType === "TIERS") return `ganhar ${tier || d.tiers[0] ? tierValue(tier ?? d.tiers[0]) : ""}`;
  if (d.discountType === "BUY") {
    if (!sameItems(d)) return d.getKind === "FREE" ? `ganhar ${getText(d, names)}` : `levar ${getText(d, names)} ${getEach(d, d.getQty)}`;
    if (d.getKind === "FREE") return `levar ${d.minQty + d.getQty} e pagar ${d.minQty}`;
    return d.getQty === 1 ? `levar o ${d.minQty + 1}º ${getValue(d)}` : `levar mais ${d.getQty} ${getEach(d, d.getQty)}`;
  }
  return `ganhar ${dealValue(d, kind)}`;
}

/** " em pedidos a partir de R$ 50" (vazio = sem mínimo) */
const minText = (d: Pick<Deal, "minTotal">) => (d.minTotal > 0 ? ` em pedidos a partir de ${reais(d.minTotal)}` : "");

/**
 * A regra em uma frase: "Leve 2 de Pizza e ganhe R$ 5 OFF", "Leve 3, pague 2 em Esfihas", "Compre 1 de Hambúrgueres e
 * leve 1 suco por R$ 2,99", "10% OFF até R$ 15 no Pix". `names`: os nomes dos itens da loja (dealNames), para dizer o item
 */
export function dealRule(d: DealTerms, kind?: StoreKind, names?: DealNames): string {
  const rule = ruleText(d, kind, names);
  const cond = condText(d, kind);
  // "R$ 5 OFF no pedido em pedidos a partir de…" repetiria a palavra
  return (d.minTotal > 0 || cond ? rule.replace(/ no pedido$/, "") : rule) + cond + minText(d);
}
function ruleText(d: DealTerms, kind?: StoreKind, names?: DealNames): string {
  const scope = scopeName(d);
  const value = dealValue(d, kind);
  const inScope = scope === null ? "" : scope ? ` em ${scope}` : " nos itens da promoção";
  if (d.discountType === "PAY") return `${value} ${scope === null ? "em qualquer item" : scope ? `em ${scope}` : "nos itens da promoção"}`;
  if (d.discountType === "PRICE") {
    const price = reais(d.discountValue);
    if (d.minQty > 1) return `${d.minQty} ${scope === null ? "itens" : scope ? `de ${scope}` : "itens da promoção"} por ${price}`;
    return `Cada item${scope === null ? "" : scope ? ` de ${scope}` : " da promoção"} por ${price}`;
  }
  if (d.discountType === "BUY") {
    if (sameItems(d)) return (d.getQty === 1 || d.getKind === "FREE" ? value : `Compre ${d.minQty} e leve mais ${d.getQty} ${getValue(d)}`) + inScope;
    if (d.getKind === "FREE") return `${d.minQty > 1 ? "Leve" : "Compre"} ${buyText(d, names)} e ganhe ${getText(d, names)}`;
    return `Compre ${buyText(d, names)} e leve ${getText(d, names)} ${getEach(d, d.getQty)}`;
  }
  if (d.discountType === "TIERS")
    return both(d.tiers.map((t) => `${tierValue(t)} ${t.by === "QTY" ? `levando ${t.from}` : `a partir de ${reais(t.from)}`}`)) + inScope;
  const many = scope === null ? "itens" : scope ? `de ${scope}` : "dos itens da promoção";
  if (d.discountType === "DELIVERY") {
    if (d.minQty === 1 && scope === null) return value;
    return `Leve ${d.minQty} ${many} e ganhe ${value.toLowerCase()}`;
  }
  const each = d.each && d.discountType === "FIXED";
  if (d.minQty > 1) return each ? `A cada ${d.minQty} ${many}, ${value}` : `Leve ${d.minQty} ${many} e ganhe ${value}`;
  if (scope === null) return each ? `${value} em cada item` : `${value} no pedido`;
  const where = scope || "itens da promoção";
  return each ? `${value} em cada item de ${where}`.replace("de itens da", "da") : `${value} em ${where}`;
}

const APART = "Adicionais são cobrados à parte.";
/** O detalhe que o cliente precisa saber antes de contar com o desconto (null = a regra já diz tudo) */
export function dealNote(d: DealOffer): string | null {
  switch (d.discountType) {
    case "PRICE":
      return APART;
    case "PAY": {
      const free = d.minQty - (d.payQty ?? d.minQty);
      return `A cada ${d.minQty}, ${free > 1 ? `os ${free} itens de menor valor saem` : "o item de menor valor sai"} de graça. ${APART}`;
    }
    case "BUY": {
      const low = sameItems(d) ? "O desconto vai no item de menor valor." : d.getKind === "FREE" ? "Ponha o brinde na sacola: ele sai de graça." : "";
      const times = !d.each ? "Vale uma vez por pedido." : sameItems(d) ? `Vale a cada ${d.minQty + d.getQty} itens.` : `Comprando ${2 * d.minQty}, ${d.getKind === "FREE" ? `ganha ${2 * d.getQty}` : `leva ${2 * d.getQty} na promoção`}.`;
      return [low, times, APART].filter(Boolean).join(" ");
    }
    case "TIERS":
      return d.maxOff > 0 && inPercent(d) ? `O desconto vai até ${reais(d.maxOff)}.` : null;
    default:
      return null;
  }
}

const NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** "Toda segunda", "Segunda e quarta, das 18:00 às 20:00", "Só em 28/12" */
export function dealWhen(d: Pick<Deal, "days" | "startDay" | "endDay" | "from" | "to">): string {
  // a semana começa na segunda
  const week = [1, 2, 3, 4, 5, 6, 0].filter((x) => d.days.includes(x));
  const names = week.map((x) => NAMES[x]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? "");
  const text = !week.length
    ? d.startDay && d.startDay === d.endDay
      ? `Só em ${ddmm(d.startDay)}`
      : [d.startDay && `De ${ddmm(d.startDay)}`, d.endDay && `${d.startDay ? "a" : "Até"} ${ddmm(d.endDay)}`].filter(Boolean).join(" ")
    : week.length === 7
      ? "Todos os dias"
      : week.length === 1
        ? `${week[0] === 0 || week[0] === 6 ? "Todo" : "Toda"} ${list}`
        : list.charAt(0).toUpperCase() + list.slice(1);
  return d.from === d.to ? text : `${text}, das ${d.from} às ${d.to}`;
}

/** PRICE: com mais itens como os que já estão na sacola, o conjunto sairia mais barato? (senão a dica prometeria à toa) */
export function worthSet(d: Deal, lines: readonly DealLine[], missing: number): boolean {
  if (d.discountType !== "PRICE") return true;
  const units = unitsOf(d, lines);
  return sum(units.slice(0, d.minQty)) + missing * (units[0] ?? 0) > d.discountValue;
}

export type DealHint = {
  deal: Deal;
  /** itens da promoção que faltam (0 = só falta o valor, ou o que se leva) */
  missing: number;
  /** centavos que faltam para o pedido mínimo ou para a faixa (0 = só faltam itens) */
  missingMoney: number;
  /** BUY: a compra está feita e ainda dá para levar estes itens com vantagem (nos outros tipos, 0) */
  gift: number;
  /** já tem desconto na sacola, e isto é o que vem a mais (a próxima faixa, mais um item com vantagem) */
  more: boolean;
  text: string;
};

/** "Falta 1 de Pizza", "Faltam 2 itens", "Falta 1 item da promoção" */
function missingText(d: Deal, n: number, names?: DealNames): string {
  const scope = scopeName(d);
  const named = d.discountType === "BUY" && scope === "" && n === 1 ? countOf(1, d, names).slice(2) : "";
  const what = scope === null ? (n > 1 ? "itens" : "item") : scope ? `de ${scope}` : named || (n > 1 ? "itens da promoção" : "item da promoção");
  return `${n > 1 ? "Faltam" : "Falta"} ${n} ${what}`;
}

/** BUY com a compra feita: "Leve 1 suco por R$ 2,99", "Escolha o brinde: 1 refrigerante", "Falta 1 de Pizza para levar o 2º com 50% OFF" */
function giftText(d: Deal, n: number, more: boolean, kind?: StoreKind, names?: DealNames): string {
  if (sameItems(d)) return more ? `Leve mais ${n} ${getEach(d, n)}${condText(d, kind)}` : `${missingText(d, n, names)} para ${dealGoal(d, kind, names)}`;
  const what = getText(d, names, n);
  if (d.getKind === "FREE") return `${more ? "Dá para levar mais um brinde" : `Escolha ${n > 1 ? "os brindes" : "o brinde"}`}: ${what}${condText(d, kind)}`;
  return `Leve ${more ? "mais " : ""}${what} ${getEach(d, n)}${condText(d, kind)}`;
}

/**
 * BUY em que o que se leva também conta como compra: com mais `n` itens, algum desconto sai? Os mais caros são a compra;
 * se o que já está na sacola custa menos que o preço da promoção, pôr mais um não baixa nada, e a dica prometeria à toa
 */
function worthGift(d: Deal, lines: readonly DealLine[], n: number): boolean {
  const s: Scope = sameItems(d) ? d : { sections: d.getSections, productIds: d.getProductIds };
  const like = [...s.sections.map((section) => ({ productId: "", section })), ...s.productIds.map((productId) => ({ productId, section: "" }))];
  // algo que só se leva nunca vira compra
  if (like.some((l) => !inDeal(d, l))) return true;
  const more = { ...(like[0] ?? { productId: "", section: "" }), qty: n, lineTotal: n * 1e8 };
  return buyPlan(d, [...lines, more]).saves > buyPlan(d, lines).saves;
}

/** O passo desta promoção que falta na sacola; null = nada falta, ou nada nela participa */
function stepOf(deal: Deal, lines: readonly DealLine[], more: boolean, kind?: StoreKind, names?: DealNames): (DealHint & { cost: number }) | null {
  const total = lines.reduce((n, l) => n + l.lineTotal, 0);
  const least = Math.max(0, deal.minTotal - total);
  const { qty, value } = counted(deal, lines);
  const mean = qty ? value / qty : 0;
  const as = (o: Partial<DealHint> & { text: string; cost: number }) => ({ deal, missing: 0, missingMoney: 0, gift: 0, more, ...o });
  if (deal.discountType === "BUY") {
    const plan = buyPlan(deal, lines);
    const gap = dealGap(deal, lines);
    if ((sameItems(deal) || !plan.missingBuy) && (gap.items || plan.open) && !worthGift(deal, lines, gap.items || plan.open)) return null;
    if (plan.missingBuy) {
      // só o que se leva está na sacola: também é um começo
      if (!qty && !lines.some((l) => inGift(deal, l) && l.lineTotal > 0)) return null;
      return as({ missing: gap.items, missingMoney: least, cost: Math.max(qty ? gap.items * mean : 1e9, least), text: `${missingText(deal, gap.items, names)} para ${dealGoal(deal, kind, names)}${least ? minText(deal) : ""}` });
    }
    // com o teto alcançado, levar mais um não tira mais nada
    if (more && deal.maxOff > 0 && plan.saves >= deal.maxOff) return null;
    if (plan.open) return as({ gift: plan.open, missingMoney: least, cost: Math.max(sameItems(deal) ? plan.open * mean : deal.getKind === "PRICE" ? deal.discountValue : 1, least), text: giftText(deal, plan.open, more, kind, names) + (least ? minText(deal) : "") });
    return least ? as({ missingMoney: least, cost: least, text: `${missingMoneyText(least)} para ${dealGoal(deal, kind, names)}` }) : null;
  }
  if (!qty) return null;
  if (deal.discountType === "TIERS") {
    const { tier, next } = tierNow(deal, lines);
    if ((tier && least) || !next) return least ? as({ missingMoney: least, cost: least, text: `${missingMoneyText(least)} para ${dealGoal(deal, kind, names, tier ?? undefined)}` }) : null;
    const goal = dealGoal(deal, kind, names, next.tier);
    if (next.items) return as({ missing: next.items, missingMoney: least, cost: Math.max(next.items * mean, least), text: `${missingText(deal, next.items, names)} para ${goal}${least ? minText(deal) : ""}` });
    const short = Math.max(next.money, least);
    const scope = scopeName(deal);
    return as({ missingMoney: short, cost: short, text: `${missingMoneyText(short)}${scope === null ? "" : scope ? ` em ${scope}` : " nos itens da promoção"} para ${goal}` });
  }
  const missing = Math.max(0, deal.minQty - qty);
  if ((!missing && !least) || !worthSet(deal, lines, missing)) return null;
  const goal = dealGoal(deal, kind, names);
  if (!missing) return as({ missingMoney: least, cost: least, text: `${missingMoneyText(least)} para ${goal}` });
  return as({ missing, missingMoney: least, cost: Math.max(missing * mean, least), text: `${missingText(deal, missing, names)} para ${goal}${least ? minText(deal) : ""}` });
}

/**
 * O que falta na sacola para a promoção mais perto de valer (null = nada na sacola participa, ou não falta nada).
 * Mais perto = a que pede gastar menos. Entrega grátis só aparece quando há, ou ainda pode haver, taxa para tirar.
 * Com uma já valendo, só fala dela mesma: a próxima faixa, ou mais um item para levar com vantagem (`more`).
 */
export function dealHint(deals: readonly Deal[], lines: readonly DealLine[], fee?: DealFee, kind?: StoreKind, how?: DealHow, names?: DealNames): DealHint | null {
  const best = bestDeal(deals, lines, fee, how);
  let near: (DealHint & { cost: number }) | null = null;
  if (best) near = best.deal.discountType === "TIERS" || best.deal.discountType === "BUY" ? stepOf(best.deal, lines, true, kind, names) : null;
  else
    for (const deal of deals) {
      if (deal.discountType === "DELIVERY" && (fee === 0 || fee === null)) continue;
      // nada falta na sacola, só a forma de pagar ou de receber: quem fala dela é askText
      if (how && dealSaves(deal, lines, fee) > 0) continue;
      const step = stepOf(deal, lines, false, kind, names);
      if (step && step.cost < (near?.cost ?? Infinity)) near = step;
    }
  if (!near) return null;
  const { cost: _cost, ...hint } = near;
  void _cost;
  return hint;
}

/** A promoção depende de como a pessoa paga ou recebe: "Pague no Pix e ganhe 5% OFF", "Retire na loja para levar 3 e pagar 2" */
export function askText(a: DealAsk, lines: readonly DealLine[], kind?: StoreKind, names?: DealNames): string {
  const d = a.deal;
  const service = kind === "service";
  const pay = a.asks.includes("payment") ? `pague ${payText(d)}` : "";
  const get = !a.asks.includes("receive") ? "" : d.receive === "PICKUP" ? (service ? "escolha o atendimento no local" : "retire na loja") : service ? "escolha o atendimento no seu endereço" : "peça para entregar";
  const act = [get, pay].filter(Boolean).join(" e ");
  // a condição já está no começo da frase
  const goal = goalText({ ...d, payWith: [], receive: "" }, kind, names, d.discountType === "TIERS" ? (tierNow(d, lines).tier ?? undefined) : undefined);
  const text = goal.startsWith("ganhar ") && !act.includes(" e ") ? `${act} e ganhe ${goal.slice(7)}` : /^[ao] /.test(goal) ? `${act} e ganhe ${goal.slice(2)}` : `${act} para ${goal}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
