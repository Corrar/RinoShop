/** Os campos da promoção como a tela mostra: abrir a salva, receber a leitura e trocar de tipo. Puro, para a tela e os testes. */
import { DEAL_QTY_MAX, GET_QTY_MAX, sameItems, type Deal, type DealType, type GetKind } from "@/lib/deal";
import type { DealFill, DealQuestion } from "@/lib/deal-read/fill";
import { MAX_MONEY_CENTS, centsToInput, parseMoney } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { NO_EXTRAS, readDiscount, readTiers, realDay, type DealItem, type TierText } from "./deal-utils";

export type { DealFill, DealQuestion };

/** `scope` e `type` vazios e `minQty` 0 = ainda sem escolha: a leitura não soube e a loja precisa dizer */
export type DealValues = Omit<DealFill, "scope" | "type"> & { scope: DealFill["scope"] | ""; type: DealType | "" };

export const EMPTY_DEAL: DealValues = {
  title: "", description: "", when: "WEEK", days: [], day: "", timed: false, from: "18:00", to: "22:00",
  scope: "ALL", sections: [], productIds: [], minQty: 1, payQty: 1, each: false, type: "FIXED", value: "", minTotal: "", ...NO_EXTRAS,
};

/** Um "pague" que vale para este "leve" */
const payFor = (minQty: number, payQty: number) => (payQty >= 1 && payQty < minQty ? payQty : Math.max(1, minQty - 1));

/** O que está salvo, do jeito que os campos mostram. Seção ou item que não existe mais fica de fora */
export function valuesOf(d: Deal | null, names: readonly string[], items: readonly DealItem[]): DealValues {
  if (!d) return EMPTY_DEAL;
  const timed = d.from !== d.to;
  const type = d.discountType;
  return {
    title: d.title,
    description: d.description,
    when: d.days.length ? "WEEK" : "DAY",
    days: d.days,
    day: d.startDay ?? "",
    timed,
    from: timed ? d.from : EMPTY_DEAL.from,
    to: timed ? d.to : EMPTY_DEAL.to,
    scope: d.productIds.length ? "ITEMS" : d.sections.length ? "SECTIONS" : "ALL",
    sections: names.filter((n) => d.sections.some((s) => normalize(s.trim()) === normalize(n))),
    productIds: d.productIds.filter((id) => items.some((i) => i.id === id)),
    minQty: d.minQty,
    payQty: payFor(d.minQty, d.payQty ?? 0),
    each: d.each,
    type,
    value: !d.discountValue ? "" : type === "PERCENT" || (type === "BUY" && d.getKind === "PERCENT") ? String(d.discountValue) : centsToInput(d.discountValue),
    minTotal: d.minTotal ? centsToInput(d.minTotal) : "",
    getScope: type !== "BUY" ? "" : sameItems(d) ? "SAME" : d.getProductIds.length ? "ITEMS" : "SECTIONS",
    getSections: names.filter((n) => d.getSections.some((s) => normalize(s.trim()) === normalize(n))),
    getProductIds: d.getProductIds.filter((id) => items.some((i) => i.id === id)),
    getQty: d.getQty,
    getKind: d.getKind,
    tierBy: d.tiers[0]?.by ?? "QTY",
    tiers: d.tiers.map((t): TierText => ({ from: t.by === "QTY" ? String(t.from) : centsToInput(t.from), kind: t.kind, value: t.kind === "PERCENT" ? String(t.value) : centsToInput(t.value) })),
    maxOff: d.maxOff ? centsToInput(d.maxOff) : "",
    payWith: d.payWith,
    receive: d.receive,
  };
}

/** Como o valor digitado é lido: % ou R$ */
const unitOf = (v: Pick<DealValues, "type" | "getKind">) => (v.type === "BUY" ? v.getKind : v.type);
/** Tipo sem valor próprio */
const bare = (v: Pick<DealValues, "type" | "getKind">) => v.type === "PAY" || v.type === "DELIVERY" || v.type === "TIERS" || (v.type === "BUY" && v.getKind === "FREE");
/** O teto só existe em desconto de % */
export const canCap = (v: Pick<DealValues, "type" | "getKind" | "tiers">) => unitOf(v) === "PERCENT" || (v.type === "TIERS" && v.tiers.some((t) => t.kind === "PERCENT"));
const cents = (text: string) => (text.trim() ? parseMoney(text) : 0);

/** A promoção como ela vai ficar, para a frase e a conta */
export function dealOf(v: DealValues): Deal {
  const type = v.type || "FIXED";
  const day = v.when === "DAY" && realDay(v.day) ? v.day : null;
  return {
    id: "",
    title: v.title,
    description: v.description,
    imageUrl: null,
    days: v.when === "WEEK" ? v.days : [],
    startDay: day,
    endDay: day,
    // só um dos horários preenchido: a frase ainda não promete horário nenhum
    from: v.timed && v.to ? v.from : "",
    to: v.timed && v.from ? v.to : "",
    sections: v.scope === "SECTIONS" ? v.sections : [],
    productIds: v.scope === "ITEMS" ? v.productIds : [],
    minQty: Math.max(1, v.minQty),
    each: (type === "FIXED" || type === "BUY") && v.each,
    discountType: type,
    discountValue: bare({ ...v, type }) ? 0 : Math.max(0, readDiscount(unitOf({ ...v, type }), v.value) || 0),
    payQty: type === "PAY" ? v.payQty : null,
    minTotal: Math.max(0, cents(v.minTotal) || 0),
    getSections: type === "BUY" && v.getScope === "SECTIONS" ? v.getSections : [],
    getProductIds: type === "BUY" && v.getScope === "ITEMS" ? v.getProductIds : [],
    getQty: type === "BUY" ? Math.min(GET_QTY_MAX, Math.max(1, v.getQty)) : 1,
    getKind: v.getKind,
    tiers: type === "TIERS" ? readTiers(v.tierBy, v.tiers).tiers : [],
    maxOff: canCap({ ...v, type }) ? Math.max(0, cents(v.maxOff) || 0) : 0,
    payWith: v.payWith.length === 3 ? [] : v.payWith,
    receive: type === "DELIVERY" ? "" : v.receive,
  };
}

const picked = (v: DealValues) => v.scope === "ALL" || (v.scope === "SECTIONS" ? v.sections.length > 0 : v.scope === "ITEMS" && v.productIds.length > 0);
const priced = (v: DealValues) => {
  if (!v.type || !(cents(v.minTotal) >= 0) || (canCap(v) && !(cents(v.maxOff) >= 0))) return false;
  if (v.type === "TIERS") return !readTiers(v.tierBy, v.tiers).error;
  if (v.type === "BUY" && !(v.getScope === "SAME" || (v.getScope === "SECTIONS" && v.getSections.length) || (v.getScope === "ITEMS" && v.getProductIds.length))) return false;
  if (v.type === "PAY") return v.payQty >= 1 && v.payQty < v.minQty;
  if (bare(v)) return true;
  const value = readDiscount(unitOf(v), v.value);
  return value > 0 && value <= (unitOf(v) === "PERCENT" ? 100 : MAX_MONEY_CENTS);
};

/** Já dá para dizer a regra ao cliente? (os dias aparecem à parte) */
export const dealReady = (v: DealValues) => picked(v) && (v.type === "TIERS" || v.minQty >= 1) && priced(v);

/* ---------------------------------- leitura --------------------------------- */

/**
 * O que a leitura entendeu entra; o que não veio fica como estava. Quando ela pergunta e a loja ainda não escolheu,
 * o campo fica sem escolha: o padrão ("loja toda", "1 item", "R$") passaria por resposta e salvaria a promoção errada.
 */
export function applyReading(v: DealValues, fill: Partial<DealFill>, asks: readonly string[], names: readonly string[], items: readonly DealItem[]): DealValues {
  const next: DealValues = { ...v, ...fill };
  next.sections = names.filter((n) => next.sections.includes(n));
  const ids = new Set(next.productIds);
  next.productIds = items.filter((i) => ids.has(i.id)).map((i) => i.id);
  next.getSections = names.filter((n) => next.getSections.includes(n));
  const gets = new Set(next.getProductIds);
  next.getProductIds = items.filter((i) => gets.has(i.id)).map((i) => i.id);
  if (asks.includes("scope") && !fill.scope && v.scope === "ALL") next.scope = "";
  if (asks.includes("discount") && !fill.type && v.type === "FIXED" && !v.value.trim()) next.type = "";
  if (asks.includes("minQty") && fill.minQty === undefined && v.minQty === 1) next.minQty = 0;
  if (next.type === "PAY") next.payQty = payFor(next.minQty, next.payQty);
  return next;
}

const FIELDS: Record<DealQuestion["field"], (keyof DealValues)[]> = {
  days: ["when", "days", "day"],
  time: ["timed", "from", "to"],
  scope: ["scope", "sections", "productIds"],
  minQty: ["minQty"],
  discount: ["type", "value", "payQty", "each", "minTotal", "getScope", "getSections", "getProductIds", "getQty", "getKind", "tierBy", "tiers", "maxOff", "payWith", "receive"],
  title: ["title"],
};

/** O campo da pergunta já tem uma resposta que serve? */
export function settled(field: DealQuestion["field"], v: DealValues): boolean {
  switch (field) {
    case "days":
      return v.when === "WEEK" ? v.days.length > 0 : realDay(v.day);
    case "time":
      return !v.timed || Boolean(v.from && v.to && v.from !== v.to);
    case "scope":
      return picked(v);
    case "minQty":
      return v.type === "TIERS" || v.minQty >= 1;
    case "discount":
      return priced(v);
    case "title":
      return v.title.trim().length >= 2;
  }
}

/** As perguntas que continuam depois de a pessoa mudar `changed` (`v`: a tela como ficou) */
export const openAsks = (asks: readonly DealQuestion[], changed: Partial<DealValues>, v: DealValues): DealQuestion[] =>
  asks.filter((a) => !FIELDS[a.field].some((k) => k in changed) || !settled(a.field, v));

/* ---------------------------- tipo e quantidade ---------------------------- */

type Rule = Pick<DealValues, "type" | "value" | "minQty" | "payQty" | "each"> & Partial<Pick<DealValues, "getKind" | "tiers">>;

/** Troca o tipo. `kept` guarda o que cada tipo tinha: 5 não pode virar 5% sozinho, mas voltar para R$ devolve o R$ 5 */
export function pickType(v: DealValues, type: DealType, kept: Map<string, Rule>): Rule {
  kept.set(v.type, { type: v.type, value: v.value, minQty: v.minQty, payQty: v.payQty, each: v.each, getKind: v.getKind, tiers: v.tiers });
  const before = kept.get(type);
  if (before) return before;
  const minQty = type === "PAY" && v.minQty < 2 ? 3 : v.minQty;
  const base: Rule = { type, value: "", minQty, payQty: type === "PAY" ? minQty - 1 : v.payQty, each: false };
  // cada compra dá direito a mais um: é o que a loja quase sempre quer dizer
  if (type === "BUY") return { ...base, minQty: 1, each: true };
  if (type === "TIERS") return { ...base, minQty: 1, tiers: v.tiers.length ? v.tiers : [{ from: "2", kind: "PERCENT", value: "" }, { from: "3", kind: "PERCENT", value: "" }] };
  return base;
}

/** BUY: troca como o item sai. 50% não pode virar R$ 50 sozinho */
export const pickKind = (v: Pick<DealValues, "getKind" | "value">, getKind: GetKind): Pick<DealValues, "getKind" | "value"> =>
  ({ getKind, value: getKind !== "FREE" && (v.getKind === "PERCENT") === (getKind === "PERCENT") ? v.value : "" });

/** Muda o "leve" e mantém quantos saem de graça: de 3 por 2 para 4 por 3 */
export function leaveMore(v: Pick<DealValues, "minQty" | "payQty">, minQty: number): Pick<DealValues, "minQty" | "payQty"> {
  const qty = Math.min(DEAL_QTY_MAX, Math.max(2, minQty));
  return { minQty: qty, payQty: Math.min(qty - 1, Math.max(1, qty - (v.minQty - v.payQty))) };
}
