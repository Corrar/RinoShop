/** Promoção do dia no painel: leitura do formulário, situação na lista e textos. Puro, para a tela, o servidor e os testes. */
import { z } from "zod";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import { DEAL_QTY_MAX, DEAL_TYPES, bySet, dealGap, dealLive, dealSaves, inDeal, nextDealDay, type Deal } from "@/lib/deal";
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

/** Formulário → campos do banco. `today`: o dia de hoje no relógio da loja */
export const dealSchema = (today: string) =>
  z
    .object({
      title: z.string().trim().min(2, "Dê um nome para a promoção.").max(DEAL_TITLE_MAX, `Use no máximo ${DEAL_TITLE_MAX} caracteres.`),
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
    })
    .transform((v, ctx) => {
      const no = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
      const week = v.when === "WEEK";
      const days = week ? [...new Set(v.days.split(",").filter((d) => /^[0-6]$/.test(d)).map(Number))].sort((a, b) => a - b) : [];
      if (week && !days.length) no("days", "Escolha pelo menos um dia.");
      if (!week && !realDay(v.day)) no("day", "Escolha o dia da promoção.");
      else if (!week && v.day < today) no("day", "Esse dia já passou.");
      const timed = v.timed === "1";
      if (timed && !(TIME.test(v.from) && TIME.test(v.to))) no("from", "Diga a hora que começa e a que termina.");
      else if (timed && v.from === v.to) no("from", "A hora de começar e a de terminar precisam ser diferentes.");
      if (!v.scope) no("scope", "Escolha o que participa.");
      const sections = v.scope === "SECTIONS" ? list(v.sections) : [];
      if (v.scope === "SECTIONS" && !sections.length) no("sections", "Escolha pelo menos uma seção.");
      const productIds = v.scope === "ITEMS" ? list(v.productIds) : [];
      if (v.scope === "ITEMS" && !productIds.length) no("productIds", "Escolha pelo menos um item.");
      if (productIds.length > DEAL_ITEMS_MAX) no("productIds", `Escolha até ${DEAL_ITEMS_MAX} itens ou use a seção.`);
      const minQty = /^\d{1,2}$/.test(v.minQty) ? Number(v.minQty) : 0;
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
      const value = type === "PAY" || type === "DELIVERY" ? 0 : readDiscount(type, v.discountValue);
      if (type === "PERCENT" && !(value >= 1 && value <= 100)) no("discountValue", "Informe uma porcentagem de 1 a 100.");
      if (v.discountType === "FIXED" && !(value > 0)) no("discountValue", "Informe o valor do desconto (ex.: 5,00).");
      if (type === "PRICE" && !(value > 0)) no("discountValue", minQty > 1 ? `Informe quanto custam os ${minQty} itens juntos (ex.: 70,00).` : "Informe por quanto sai cada item (ex.: 20,00).");
      if (v.discountType && type !== "PERCENT" && value > MAX_MONEY_CENTS) no("discountValue", "Valor alto demais.");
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
        each: type === "FIXED" && v.each === "1",
        discountType: type,
        discountValue: value,
        payQty: type === "PAY" ? pay : null,
        minTotal: least,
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
  return { key: "NEXT", label: `${d.days.length ? "Volta" : "Começa"} ${when}` };
}

const SAVED = {
  nova: "Promoção no ar! O desconto já entra sozinho na sacola.",
  marcada: "Promoção criada. Ela começa sozinha no dia.",
  criada: "Promoção criada. Ela aparece quando sua loja estiver no ar.",
  editada: "Promoção salva.",
  pausada: "Promoção salva. Ela continua pausada até você ligar.",
  apagada: "Promoção apagada.",
} as const;
export type DealSaved = keyof typeof SAVED;
export const dealSavedText = (key: unknown): string | null => (typeof key === "string" && Object.hasOwn(SAVED, key) ? SAVED[key as DealSaved] : null);

/* ------------------------------ itens e resumo ----------------------------- */

/** Item da loja que o cliente põe na sacola. `price`: o menor preço que ele paga hoje */
export type DealItem = { id: string; name: string; section: string; price: number; /** com o tamanho ou a escolha obrigatória mais cara, quando muda o preço */ top?: number; /** vendido por peso ou medida: não serve de exemplo de conta */ loose?: boolean };

type Rule = Pick<Deal, "sections" | "productIds"> & { discountType?: string };
/** Itens que participam; em "leve e pague" e no preço especial, o vendido por peso ou medida fica de fora */
export const joining = <T extends DealItem>(d: Rule, items: readonly T[]): T[] => items.filter((i) => inDeal(d, { productId: i.id, section: i.section, measure: i.loose }));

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
  const paid = joining(d, items).filter((i) => i.price > 0 && !i.loose).sort((a, b) => a.price - b.price);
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

const NO_FEE: Record<CouponIdle, string> = {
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
