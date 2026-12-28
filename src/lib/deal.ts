import { addDays, weekdayOf } from "./calendar-grid";
import { money } from "./format";
import { parseHours, zonedClock } from "./hours";
import { parseSlot, slotDay } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { normalize } from "./utils";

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
  discountType: "PERCENT" | "FIXED";
  /** % ou centavos */
  discountValue: number;
};

/** O que a promoção olha em cada linha da sacola */
export type DealLine = { productId: string; qty: number; lineTotal: number; section?: string | null; priceType?: string | null };

/** promoções cadastradas por loja (ligadas ou não) */
export const MAX_DEALS = 20;
export const DEAL_QTY_MAX = 20;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);

/** Linha do banco → promoção (campo Json estragado vira vazio, nunca derruba a loja) */
export function parseDeal(r: Omit<Deal, "days" | "sections" | "productIds" | "discountType"> & { days: unknown; sections: unknown; productIds: unknown; discountType: string }): Deal {
  const ok = TIME.test(r.from) && TIME.test(r.to);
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
    minQty: Math.max(1, Math.trunc(r.minQty) || 1),
    each: r.each,
    discountType: r.discountType === "PERCENT" ? "PERCENT" : "FIXED",
    discountValue: Math.max(0, r.discountValue),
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

/** O item participa? Sob orçamento não tem preço para descontar */
export function inDeal(d: Pick<Deal, "sections" | "productIds">, l: Pick<DealLine, "productId" | "section" | "priceType">): boolean {
  if (l.priceType === "QUOTE") return false;
  if (!d.sections.length && !d.productIds.length) return true;
  if (d.productIds.includes(l.productId)) return true;
  return Boolean(l.section?.trim()) && d.sections.some((s) => key(s) === key(l.section));
}

/** Quantos itens da sacola contam e quanto somam. Item grátis não completa a quantidade */
export function counted(d: Deal, lines: readonly DealLine[]) {
  const mine = lines.filter((l) => l.lineTotal > 0 && inDeal(d, l));
  return { qty: mine.reduce((n, l) => n + l.qty, 0), value: mine.reduce((n, l) => n + l.lineTotal, 0) };
}

/** Centavos que a promoção tira desta sacola (0 = ainda não atingiu a quantidade) */
export function dealSaves(d: Deal, lines: readonly DealLine[]): number {
  const { qty, value } = counted(d, lines);
  if (qty < d.minQty || value <= 0) return 0;
  const off = d.discountType === "PERCENT" ? Math.round((value * Math.min(100, d.discountValue)) / 100) : d.discountValue * (d.each ? Math.floor(qty / d.minQty) : 1);
  return Math.max(0, Math.min(value, off));
}

/** Com mais de uma valendo, entra a que desconta mais (não somam) */
export function bestDeal(deals: readonly Deal[], lines: readonly DealLine[]): { deal: Deal; saves: number } | null {
  let best: { deal: Deal; saves: number } | null = null;
  for (const deal of deals) {
    const saves = dealSaves(deal, lines);
    if (saves > (best?.saves ?? 0)) best = { deal, saves };
  }
  return best;
}

/* ---------------------------------- textos ---------------------------------- */

/** "R$ 5 OFF", "20% OFF" */
export const dealValue = (d: Pick<Deal, "discountType" | "discountValue">) =>
  d.discountType === "PERCENT" ? `${d.discountValue}% OFF` : `${money(d.discountValue).replace(",00", "").replace(/\u00a0/g, " ")} OFF`;

/** "Pizza", "Pizza e Bebidas", "dos itens da promoção" (null = loja toda) */
const scopeName = (d: Pick<Deal, "sections" | "productIds">) =>
  !d.sections.length && !d.productIds.length ? null : d.productIds.length || d.sections.length > 2 ? "" : d.sections.join(" e ");

/** A regra em uma frase: "Leve 2 de Pizza e ganhe R$ 5 OFF" */
export function dealRule(d: Pick<Deal, "sections" | "productIds" | "minQty" | "each" | "discountType" | "discountValue">): string {
  const scope = scopeName(d);
  const many = scope === null ? "itens" : scope ? `de ${scope}` : "dos itens da promoção";
  const each = d.each && d.discountType === "FIXED";
  if (d.minQty > 1) return each ? `A cada ${d.minQty} ${many}, ${dealValue(d)}` : `Leve ${d.minQty} ${many} e ganhe ${dealValue(d)}`;
  if (scope === null) return each ? `${dealValue(d)} em cada item` : `${dealValue(d)} no pedido`;
  const where = scope || "itens da promoção";
  return each ? `${dealValue(d)} em cada item de ${where}`.replace("de itens da", "da") : `${dealValue(d)} em ${where}`;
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

/** O que falta na sacola para a promoção mais perto de valer (null = nada na sacola participa, ou alguma já vale) */
export function dealHint(deals: readonly Deal[], lines: readonly DealLine[]): { deal: Deal; missing: number; text: string } | null {
  if (bestDeal(deals, lines)) return null;
  let near: { deal: Deal; missing: number } | null = null;
  for (const deal of deals) {
    const { qty } = counted(deal, lines);
    const missing = deal.minQty - qty;
    if (qty > 0 && missing > 0 && missing < (near?.missing ?? Infinity)) near = { deal, missing };
  }
  if (!near) return null;
  const scope = scopeName(near.deal);
  const what = scope === null ? (near.missing > 1 ? "itens" : "item") : scope ? `de ${scope}` : near.missing > 1 ? "itens da promoção" : "item da promoção";
  return { ...near, text: `${near.missing > 1 ? "Faltam" : "Falta"} ${near.missing} ${what} para ganhar ${dealValue(near.deal)}` };
}
