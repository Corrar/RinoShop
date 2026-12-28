import "server-only";
import { DEAL_TITLE_MAX, dealOver, type DealItem } from "@/components/painel/deal-utils";
import { addDays, diffDays, WEEK_HEAD, weekdayOf } from "@/lib/calendar-grid";
import { parseOptionGroups } from "@/lib/cart";
import { db } from "@/lib/db";
import { MAX_DEALS, dealMoment, dealRule, parseDeal, reais, type Deal } from "@/lib/deal";
import { dealItemWhere, getDealItems } from "@/lib/deal-items";
import type { DealFill } from "@/lib/deal-read/fill";
import { storeFeeRange } from "@/lib/delivery-text";
import { centsToInput, number } from "@/lib/format";
import { neverOpens, parseHours } from "@/lib/hours";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { normalize } from "@/lib/utils";
import { storeKindOf, type StoreKind } from "@/lib/verticals";

/**
 * Promoções prontas para um toque. O motivo é sempre um dado da loja: o dia mais fraco só aparece com pedidos
 * suficientes; sem isso a ideia vem do cardápio, e o texto diz que vem dele. Nada é publicado: a sugestão abre o
 * formulário preenchido.
 */

export type DealSuggestion = {
  /** estável: é o que vai no endereço (/painel/promocoes/novo?s=chave) e é refeito com os dados da hora */
  key: "dia" | "secao" | "entrega" | "item";
  title: string;
  rule: string;
  reason: string;
  fill: DealFill;
};

/** `plain`: preço fechado, sem promoção e sem escolha paga. Só ele aceita preço especial (o tamanho grande sairia pelo do pequeno) */
export type SuggestItem = DealItem & { plain: boolean };
/** Pedidos concluídos em semanas inteiras, por dia da semana (0 = domingo) */
export type WeekCount = { weeks: number; byDay: number[] };
export type SuggestData = {
  kind: StoreKind;
  /** itens à venda que podem entrar em promoção */
  items: SuggestItem[];
  /** dias em que a loja abre */
  openDays: number[];
  /** maior taxa de entrega em centavos; null = não cobra ou não entrega */
  fee: number | null;
  /** a taxa muda de um bairro para outro */
  feeVaries?: boolean;
  week: WeekCount | null;
  /** valor do pedido do meio; null = poucos pedidos para dizer */
  typical: number | null;
  /** o que a loja já tem, ligado ou pausado (as que terminaram ficam de fora) */
  deals: readonly Deal[];
};

export const MAX_SUGGESTIONS = 3;
/** o desconto sugerido não passa disto */
const MAX_OFF = 0.15;
const WEEKS = 8;
const MIN_WEEKS = 4;
const MIN_ORDERS = 20;
const MIN_TYPICAL = 10;
/** acima disto, "leve 2" não é um pedido comum */
const DEAR = 10_000;

/* --------------------------------- pedidos --------------------------------- */

/** Pedidos por dia da semana, só em semanas inteiras e sem o dia de hoje: assim todo dia aparece o mesmo tanto de vezes */
export function countWeeks(orders: readonly { day: string }[], today: string): WeekCount | null {
  const past = orders.map((o) => o.day).filter((d) => d < today).sort();
  const weeks = past.length ? Math.min(WEEKS, Math.floor(diffDays(past[0], today) / 7)) : 0;
  if (!weeks) return null;
  const from = addDays(today, -7 * weeks);
  const byDay = Array<number>(7).fill(0);
  for (const d of past) if (d >= from) byDay[weekdayOf(d)]++;
  return { weeks, byDay };
}

/** O valor do meio; null = poucos pedidos */
export function medianOf(values: readonly number[]): number | null {
  const list = values.filter((v) => v > 0).sort((a, b) => a - b);
  return list.length < MIN_TYPICAL ? null : list[Math.floor(list.length / 2)];
}

/** O dia em que a loja abre e vende bem menos que nos outros; null = faltam pedidos ou a diferença é pequena */
export function weakDay(week: WeekCount | null, openDays: readonly number[]): { day: number; count: number; others: number; weeks: number } | null {
  if (!week || week.weeks < MIN_WEEKS || openDays.length < 3) return null;
  const total = openDays.reduce((n, d) => n + week.byDay[d], 0);
  if (total < MIN_ORDERS) return null;
  const day = openDays.reduce((a, b) => (week.byDay[b] < week.byDay[a] ? b : a));
  const count = week.byDay[day];
  const others = (total - count) / (openDays.length - 1);
  return count <= others * 0.6 && others - count >= 3 ? { day, count, others: Math.round(others), weeks: week.weeks } : null;
}

/* ---------------------------------- valores --------------------------------- */

const STEPS = [5000, 4000, 3000, 2500, 2000, 1500, 1000, 800, 500, 300, 200];
/** O maior desconto redondo que cabe em `max` centavos (0 = nenhum) */
const niceOff = (max: number) => (max >= 10_000 ? Math.floor(max / 5000) * 5000 : (STEPS.find((v) => v <= max) ?? 0));
/** Pedido mínimo redondo, para cima */
const niceMin = (v: number) => Math.ceil(v / (v > 10_000 ? 1000 : 500)) * (v > 10_000 ? 1000 : 500);
/** Preço redondo perto de 10% abaixo de `full`, sem passar do limite; null = não dá para arredondar */
function nicePrice(full: number): number | null {
  for (const step of [500, 100]) {
    const v = Math.floor((full * 0.9) / step) * step;
    if (v >= full * (1 - MAX_OFF)) return v;
  }
  return null;
}
const middle = <T extends { price: number }>(list: readonly T[]): T => [...list].sort((a, b) => a.price - b.price)[Math.floor(list.length / 2)];

/* --------------------------------- sugestões -------------------------------- */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const same = (a: string, b: string) => normalize(a.trim()) === normalize(b.trim());
/** Cabe no campo do nome, sem cortar palavra */
function fitTitle(s: string): string {
  if (s.length <= DEAL_TITLE_MAX) return s;
  const cut = s.slice(0, DEAL_TITLE_MAX);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), DEAL_TITLE_MAX / 2)).replace(/[\s,;:.]+$/, "");
}

export function suggestDeals(data: SuggestData): DealSuggestion[] {
  const { kind, openDays, deals } = data;
  const items = data.items.filter((i) => i.price > 0);
  if (!items.length || !openDays.length) return [];
  // cada ideia cai num dia ainda sem promoção; se todos têm, repete o primeiro. Começa pelo meio da semana
  const taken = new Set(deals.flatMap((d) => d.days));
  const nextDay = () => {
    const order = [2, 3, 4, 1, 5, 6, 0].filter((d) => openDays.includes(d));
    const day = order.find((d) => !taken.has(d)) ?? order[0];
    taken.add(day);
    return day;
  };
  const make = (key: DealSuggestion["key"], day: number, title: string, reason: string, over: Partial<DealFill>): DealSuggestion => {
    const fill: DealFill = {
      title: fitTitle(title), description: "", when: "WEEK", days: [day], day: "", timed: false, from: "18:00", to: "22:00",
      scope: "ALL", sections: [], productIds: [], minQty: 1, payQty: 1, each: false, type: "FIXED", value: "", minTotal: "", ...over,
    };
    return { key, title: fill.title, rule: ruleOf(fill, kind), reason, fill };
  };
  const out: DealSuggestion[] = [];

  const weak = weakDay(data.week, openDays);
  if (weak && !deals.some((d) => d.days.includes(weak.day))) {
    taken.add(weak.day);
    const name = WEEK_HEAD[weak.day].long;
    const least = data.typical ? niceMin(data.typical) : 0;
    const off = niceOff(least * MAX_OFF);
    const had = weak.count ? `${number(weak.count)} ${weak.count === 1 ? "pedido" : "pedidos"}` : "nenhum pedido";
    const on = weak.day === 0 || weak.day === 6 ? "no" : "na";
    out.push(
      make("dia", weak.day, `${cap(name)} com desconto`, `Em ${weak.weeks} semanas, ${had} ${on} ${name}. Nos outros dias, média de ${number(weak.others)}.`,
        off ? { value: centsToInput(off), minTotal: centsToInput(least) } : { type: "PERCENT", value: "10" }),
    );
  }

  const section = biggestSection(items, deals);
  if (section) {
    const day = nextDay();
    out.push(make("secao", day, `${cap(WEEK_HEAD[day].long)} é dia de ${section.name}`, `São ${number(section.items.length)} itens para o cliente escolher.`, { scope: "SECTIONS", sections: [section.name], ...sectionRule(section.items, kind) }));
  }

  const fee = data.fee ?? 0;
  if (fee > 0 && !deals.some((d) => d.discountType === "DELIVERY")) {
    const usual = data.typical ?? middle(items).price * 2;
    const least = niceMin(Math.max(fee / MAX_OFF, data.typical ?? 0));
    // taxa grande para o que a loja vende: ninguém chegaria no mínimo
    if (least <= usual * 3) {
      const day = nextDay();
      const trip = kind === "service" ? { free: "deslocamento", my: "Seu" } : { free: "entrega", my: "Sua" };
      out.push(
        make("entrega", day, `${cap(WEEK_HEAD[day].long)} com ${trip.free} grátis`, `${trip.my} ${trip.free} custa ${data.feeVaries ? "até " : ""}${reais(fee)}: ${Math.round((fee / least) * 100)}% de um pedido de ${reais(least)}.`,
          { type: "DELIVERY", minTotal: centsToInput(least) }),
      );
    }
  }

  const singles = items.filter((i) => i.plain && !i.loose && nicePrice(i.price) && !deals.some((d) => d.productIds.includes(i.id)));
  if (out.length < MAX_SUGGESTIONS && singles.length && !deals.some((d) => d.discountType === "PRICE" && d.minQty === 1)) {
    const pick = middle(singles);
    const day = nextDay();
    out.push(
      make("item", day, `Oferta de ${WEEK_HEAD[day].long}: ${pick.name}`, `Hoje custa ${reais(pick.price)}${singles.length > 2 ? ", um preço do meio da sua loja" : ""}.`,
        { scope: "ITEMS", productIds: [pick.id], type: "PRICE", value: centsToInput(nicePrice(pick.price)) }),
    );
  }
  return out.slice(0, MAX_SUGGESTIONS);
}

const ruleOf = (f: DealFill, kind: StoreKind) =>
  dealRule({ sections: f.sections, productIds: f.productIds, minQty: f.minQty, each: f.each, discountType: f.type, discountValue: cents(f), payQty: f.type === "PAY" ? f.payQty : null, minTotal: toCents(f.minTotal) }, kind);
const toCents = (text: string) => Math.round(Number(text.replace(",", ".") || 0) * 100);
const cents = (f: DealFill) => (f.type === "PERCENT" ? Number(f.value) : toCents(f.value));

/** A seção com mais itens (3 ou mais) que ainda não tem promoção */
function biggestSection(items: readonly SuggestItem[], deals: readonly Deal[]) {
  const groups = new Map<string, { name: string; items: SuggestItem[] }>();
  for (const i of items) {
    if (!i.section || i.loose) continue;
    const key = normalize(i.section);
    const g = groups.get(key) ?? { name: i.section, items: [] };
    g.items.push(i);
    groups.set(key, g);
  }
  const has = (g: { name: string; items: SuggestItem[] }) =>
    deals.some((d) => d.sections.some((s) => same(s, g.name)) || g.items.filter((i) => d.productIds.includes(i.id)).length * 2 >= g.items.length);
  return [...groups.values()].filter((g) => g.items.length >= 3 && !has(g)).sort((a, b) => b.items.length - a.items.length)[0] ?? null;
}

/** O desconto de uma seção: levar 2 quando isso é comum; senão, 10% */
function sectionRule(items: readonly SuggestItem[], kind: StoreKind): Partial<DealFill> {
  const mid = middle(items).price;
  const cheap = Math.min(...items.map((i) => i.price));
  if (kind === "service" || mid > DEAR) return { type: "PERCENT", value: "10" };
  if (items.every((i) => i.plain && i.price === mid)) {
    const both = nicePrice(mid * 2);
    if (both) return { minQty: 2, type: "PRICE", value: centsToInput(both) };
  }
  // no item mais barato o mesmo desconto pesa mais: ele também tem limite
  const off = niceOff(Math.min(mid * 2 * MAX_OFF, cheap * 2 * 0.25));
  return off ? { minQty: 2, value: centsToInput(off) } : { minQty: 2, type: "PERCENT", value: "10" };
}

/* ---------------------------------- servidor --------------------------------- */

async function loadData(storeId: string, now: Date): Promise<SuggestData | null> {
  const [store, rows, base, extra] = await Promise.all([
    db.store.findUnique({ where: { id: storeId }, select: { state: true, openingHours: true, offersServices: true, deliveryAvailable: true, deliveryFee: true, deliveryZones: true, deliveryZonesOnly: true, category: { select: { slug: true } } } }),
    db.storeDeal.findMany({ where: { storeId } }),
    getDealItems(storeId),
    db.product.findMany({ where: { ...dealItemWhere(storeId), available: true }, select: { id: true, price: true, promoPrice: true, priceType: true, options: true, comboItems: true } }),
  ]);
  if (!store || rows.length >= MAX_DEALS) return null;
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  // uma semana a mais: o primeiro pedido diz desde quando dá para contar, e pode ter caído depois de um dia fechado
  const orders = await db.order.findMany({
    where: { storeId, status: "COMPLETED", createdAt: { gte: new Date(now.getTime() - (WEEKS + 1) * 7 * 86_400_000) } },
    orderBy: { createdAt: "desc" },
    take: 5000,
    select: { createdAt: true, preferredSlot: true, subtotal: true },
  });
  // agendado conta no dia marcado, que é o da promoção
  const days = orders.map((o) => ({ day: slotDay(dealMoment(o.preferredSlot, o.createdAt, tz), 0, tz), subtotal: o.subtotal }));
  const sale = new Map(extra.map((p) => [p.id, p]));
  const items = base.flatMap((i): SuggestItem[] => {
    const p = sale.get(i.id);
    if (!p) return [];
    const paid = parseOptionGroups(p.options).some((g) => g.role || g.choices.some((c) => c.price > 0));
    return [{ ...i, plain: p.priceType === "FIXED" && !paid && !(Array.isArray(p.comboItems) && p.comboItems.length) && (p.promoPrice == null || p.promoPrice >= p.price) }];
  });
  const hours = parseHours(store.openingHours);
  // sem horário informado: os dias úteis, que quase toda loja abre
  const openDays = neverOpens(hours) ? [] : Object.keys(hours).length ? [0, 1, 2, 3, 4, 5, 6].filter((d) => hours[String(d)]?.length) : [1, 2, 3, 4, 5];
  const fees = store.deliveryAvailable ? storeFeeRange(store) : { min: null, max: null };
  return {
    kind: storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }),
    items,
    openDays,
    fee: fees.max || null,
    feeVaries: fees.min !== fees.max,
    week: countWeeks(days, today),
    typical: medianOf(days.map((o) => o.subtotal)),
    deals: rows.map(parseDeal).filter((d) => !dealOver(d, now, tz, store.openingHours)),
  };
}

/** Até 3 promoções prontas para esta loja, com o motivo. Vazio = nada a sugerir */
export async function getDealSuggestions(storeId: string, now = new Date()): Promise<DealSuggestion[]> {
  const data = await loadData(storeId, now);
  return data ? suggestDeals(data) : [];
}

/** A sugestão de /painel/promocoes/novo?s=chave, refeita com os dados de agora; null = não vale mais */
export async function getDealSuggestion(storeId: string, key: unknown): Promise<DealSuggestion | null> {
  if (typeof key !== "string" || !/^[a-z]{3,10}$/.test(key)) return null;
  return (await getDealSuggestions(storeId)).find((s) => s.key === key) ?? null;
}
