import { addDays, weekdayOf } from "./calendar-grid";
import { money } from "./format";
import { parseHours, zonedClock } from "./hours";
import { parseSlot, slotDay } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { normalize } from "./utils";
import { freeDeliveryName, type StoreKind } from "./verticals";

/**
 * PERCENT e FIXED: desconto em % ou em R$. PAY: leve `minQty`, pague `payQty`. PRICE: cada conjunto de `minQty` itens
 * por `discountValue` centavos. DELIVERY: a taxa de entrega sai de graça.
 */
export const DEAL_TYPES = ["PERCENT", "FIXED", "PAY", "PRICE", "DELIVERY"] as const;
export type DealType = (typeof DEAL_TYPES)[number];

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
  /** desconto em R$: repete a cada `minQty` itens (false = uma vez por pedido) */
  each: boolean;
  discountType: DealType;
  /** % (PERCENT) ou centavos (FIXED; PRICE = o preço do conjunto); 0 em PAY e DELIVERY */
  discountValue: number;
  /** PAY: quantos o cliente paga (1 <= payQty < minQty); null nos outros tipos */
  payQty: number | null;
  /** pedido mínimo em centavos, contado na sacola toda antes de descontos (0 = sem mínimo) */
  minTotal: number;
};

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
const isType = (v: string): v is DealType => (DEAL_TYPES as readonly string[]).includes(v);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);

/** Linha do banco → promoção (campo Json estragado vira vazio, nunca derruba a loja) */
export function parseDeal(r: Omit<Deal, "days" | "sections" | "productIds" | "discountType"> & { days: unknown; sections: unknown; productIds: unknown; discountType: string }): Deal {
  const ok = TIME.test(r.from) && TIME.test(r.to);
  const minQty = Math.max(1, Math.trunc(r.minQty) || 1);
  return {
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
    discountValue: isType(r.discountType) ? Math.max(0, r.discountValue) : 0,
    payQty: r.discountType === "PAY" && r.payQty !== null && Number.isInteger(r.payQty) && r.payQty >= 1 && r.payQty < minQty ? r.payQty : null,
    minTotal: Math.max(0, Math.trunc(r.minTotal) || 0),
  };
}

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
export function dealLive(d: Deal, at: Date, tz: StoreZone = DEFAULT_ZONE, openingHours?: string | null): boolean {
  const day = slotDay(at, 0, tz);
  const before = addDays(day, -1);
  const { minutes } = zonedClock(at, tz);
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

/** O item participa? Sob orçamento não tem preço para descontar; por peso ou medida não entra em PAY nem em PRICE */
export function inDeal(d: Pick<Deal, "sections" | "productIds"> & { discountType?: string }, l: Pick<DealLine, "productId" | "section" | "priceType" | "measure">): boolean {
  if (l.priceType === "QUOTE" || (l.measure && bySet(d))) return false;
  if (!d.sections.length && !d.productIds.length) return true;
  if (d.productIds.includes(l.productId)) return true;
  return Boolean(l.section?.trim()) && d.sections.some((s) => key(s) === key(l.section));
}

/** Preço de uma unidade sem os adicionais opcionais */
const basePrice = (l: DealLine) => (l.qty > 0 ? Math.max(0, Math.round(l.lineTotal / l.qty) - (l.extras ?? 0)) : 0);
/** As linhas que contam. Item grátis não completa a quantidade (em PAY e PRICE, nem o que só cobra os adicionais) */
const mineOf = (d: Deal, lines: readonly DealLine[]) => lines.filter((l) => (bySet(d) ? basePrice(l) : l.lineTotal) > 0 && inDeal(d, l));

/** Quantos itens da sacola contam e quanto somam */
export function counted(d: Deal, lines: readonly DealLine[]) {
  const mine = mineOf(d, lines);
  return { qty: mine.reduce((n, l) => n + l.qty, 0), value: mine.reduce((n, l) => n + l.lineTotal, 0) };
}

/** O que falta para a regra valer: itens da promoção e centavos para o pedido mínimo (os dois 0 = nada falta) */
export function dealGap(d: Deal, lines: readonly DealLine[]): { items: number; money: number } {
  const total = lines.reduce((n, l) => n + l.lineTotal, 0);
  return { items: Math.max(0, d.minQty - counted(d, lines).qty), money: Math.max(0, d.minTotal - total) };
}

/** Preço de cada unidade que participa, da mais cara para a mais barata */
const unitsOf = (d: Deal, lines: readonly DealLine[]) => mineOf(d, lines).flatMap((l) => Array<number>(l.qty).fill(basePrice(l))).sort((a, b) => b - a);
const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);

/** Centavos que a promoção tira desta sacola (0 = ainda não vale). `fee`: a taxa que a entrega grátis pode tirar */
export function dealSaves(d: Deal, lines: readonly DealLine[], fee?: DealFee): number {
  const gap = dealGap(d, lines);
  if (gap.items > 0 || gap.money > 0) return 0;
  const { qty, value } = counted(d, lines);
  const upTo = (off: number) => Math.max(0, Math.min(value, off));
  switch (d.discountType) {
    case "PERCENT":
      return upTo(Math.round((value * Math.min(100, d.discountValue)) / 100));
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
export function bestDeal(deals: readonly Deal[], lines: readonly DealLine[], fee?: DealFee): { deal: Deal; saves: number } | null {
  let best: { deal: Deal; saves: number } | null = null;
  for (const deal of deals) {
    const saves = dealSaves(deal, lines, fee);
    if (saves > (best?.saves ?? 0)) best = { deal, saves };
  }
  return best;
}

/* ---------------------------------- textos ---------------------------------- */

type Offer = Pick<Deal, "discountType" | "discountValue" | "minQty" | "payQty">;
/** "R$ 5", "R$ 12,50" */
export const reais = (cents: number) => money(cents).replace(",00", "").replace(/\u00a0/g, " ");

/** O que se ganha, curto: "R$ 5 OFF", "20% OFF", "Leve 3, pague 2", "2 por R$ 70", "Por R$ 20", "Entrega grátis" */
export function dealValue(d: Offer, kind?: StoreKind): string {
  switch (d.discountType) {
    case "PERCENT":
      return `${d.discountValue}% OFF`;
    case "FIXED":
      return `${reais(d.discountValue)} OFF`;
    case "PAY":
      return `Leve ${d.minQty}, pague ${d.payQty ?? d.minQty}`;
    case "PRICE":
      return d.minQty > 1 ? `${d.minQty} por ${reais(d.discountValue)}` : `Por ${reais(d.discountValue)}`;
    case "DELIVERY":
      return freeDeliveryName(kind);
  }
}

/** A oferta em duas linhas, para o quadro sem foto: "R$ 5" + "OFF", "Leve 3" + "pague 2", "R$ 70" + "por 2 itens" */
export function dealTile(d: Offer, kind?: StoreKind): { big: string; small: string } {
  if (d.discountType === "PAY") return { big: `Leve ${d.minQty}`, small: `pague ${d.payQty ?? d.minQty}` };
  if (d.discountType === "PRICE") return { big: reais(d.discountValue), small: d.minQty > 1 ? `por ${d.minQty} itens` : "cada item" };
  const [big, small] = d.discountType === "DELIVERY" ? freeDeliveryName(kind).split(" ") : [dealValue(d).replace(" OFF", ""), "OFF"];
  return { big, small };
}

/** "Faltam R$ 8" */
export const missingMoneyText = (cents: number) => `${cents < 200 ? "Falta" : "Faltam"} ${reais(cents)}`;

/** Para completar "Falta 1 para …": "ganhar R$ 5 OFF", "levar 3 e pagar 2", "levar 2 por R$ 70", "a entrega grátis" */
export function dealGoal(d: Offer, kind?: StoreKind): string {
  if (d.discountType === "PAY") return `levar ${d.minQty} e pagar ${d.payQty ?? d.minQty}`;
  if (d.discountType === "PRICE") return d.minQty > 1 ? `levar ${d.minQty} por ${reais(d.discountValue)}` : `pagar ${reais(d.discountValue)} em cada item`;
  if (d.discountType === "DELIVERY") return `${kind === "service" ? "o" : "a"} ${freeDeliveryName(kind).toLowerCase()}`;
  return `ganhar ${dealValue(d, kind)}`;
}

/** "Pizza", "Pizza e Bebidas", "" = itens escolhidos (null = loja toda) */
const scopeName = (d: Pick<Deal, "sections" | "productIds">) =>
  !d.sections.length && !d.productIds.length ? null : d.productIds.length || d.sections.length > 2 ? "" : d.sections.join(" e ");

/** " em pedidos a partir de R$ 50" (vazio = sem mínimo) */
const minText = (d: Pick<Deal, "minTotal">) => (d.minTotal > 0 ? ` em pedidos a partir de ${reais(d.minTotal)}` : "");

/** A regra em uma frase: "Leve 2 de Pizza e ganhe R$ 5 OFF", "Leve 3, pague 2 em Esfihas", "Entrega grátis em pedidos a partir de R$ 50" */
export function dealRule(d: Pick<Deal, "sections" | "productIds" | "minQty" | "each" | "discountType" | "discountValue" | "payQty" | "minTotal">, kind?: StoreKind): string {
  const rule = ruleText(d, kind);
  // "R$ 5 OFF no pedido em pedidos a partir de…" repetiria a palavra
  return (d.minTotal > 0 ? rule.replace(/ no pedido$/, "") : rule) + minText(d);
}
function ruleText(d: Parameters<typeof dealRule>[0], kind?: StoreKind): string {
  const scope = scopeName(d);
  const value = dealValue(d, kind);
  if (d.discountType === "PAY") return `${value} ${scope === null ? "em qualquer item" : scope ? `em ${scope}` : "nos itens da promoção"}`;
  if (d.discountType === "PRICE") {
    const price = reais(d.discountValue);
    if (d.minQty > 1) return `${d.minQty} ${scope === null ? "itens" : scope ? `de ${scope}` : "itens da promoção"} por ${price}`;
    return `Cada item${scope === null ? "" : scope ? ` de ${scope}` : " da promoção"} por ${price}`;
  }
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

/** O detalhe que o cliente precisa saber antes de contar com o desconto (null = a regra já diz tudo) */
export function dealNote(d: Offer): string | null {
  if (d.discountType === "PRICE") return "Adicionais são cobrados à parte.";
  if (d.discountType !== "PAY") return null;
  const free = d.minQty - (d.payQty ?? d.minQty);
  return `A cada ${d.minQty}, ${free > 1 ? `os ${free} itens de menor valor saem` : "o item de menor valor sai"} de graça. Adicionais são cobrados à parte.`;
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
  /** itens da promoção que faltam (0 = só falta o valor) */
  missing: number;
  /** centavos que faltam para o pedido mínimo (0 = só faltam itens) */
  missingMoney: number;
  text: string;
};

/**
 * O que falta na sacola para a promoção mais perto de valer (null = nada na sacola participa, ou alguma já vale).
 * Mais perto = a que pede gastar menos. Entrega grátis só aparece quando há, ou ainda pode haver, taxa para tirar.
 */
export function dealHint(deals: readonly Deal[], lines: readonly DealLine[], fee?: DealFee, kind?: StoreKind): DealHint | null {
  if (bestDeal(deals, lines, fee)) return null;
  let near: { deal: Deal; missing: number; missingMoney: number; cost: number } | null = null;
  for (const deal of deals) {
    if (deal.discountType === "DELIVERY" && (fee === 0 || fee === null)) continue;
    const { qty, value } = counted(deal, lines);
    const { items: missing, money: missingMoney } = dealGap(deal, lines);
    if (!qty || (!missing && !missingMoney) || !worthSet(deal, lines, missing)) continue;
    const cost = Math.max((missing * value) / qty, missingMoney);
    if (cost < (near?.cost ?? Infinity)) near = { deal, missing, missingMoney, cost };
  }
  if (!near) return null;
  const { deal, missing, missingMoney } = near;
  const goal = dealGoal(deal, kind);
  if (!missing) return { deal, missing, missingMoney, text: `${missingMoneyText(missingMoney)} para ${goal}` };
  const scope = scopeName(deal);
  const what = scope === null ? (missing > 1 ? "itens" : "item") : scope ? `de ${scope}` : missing > 1 ? "itens da promoção" : "item da promoção";
  return { deal, missing, missingMoney, text: `${missing > 1 ? "Faltam" : "Falta"} ${missing} ${what} para ${goal}${missingMoney ? minText(deal) : ""}` };
}
