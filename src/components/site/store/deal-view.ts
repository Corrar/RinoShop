import type { CartLine, CartTotals, FulfillmentMode } from "@/lib/cart";
import { bestDeal, counted, dealGap, dealGoal, dealHint, dealSaves, dealValue, dealWhen, inDeal, missingMoneyText, reais, worthSet, type Deal, type DealFee, type DealHint } from "@/lib/deal";
import { priceNow } from "@/lib/deal-picks";
import { endsText } from "@/lib/deal-today";
import { shownPrice, type ShownPrice } from "@/lib/price-type";
import { freeDeliveryName, type StoreKind } from "@/lib/verticals";
import type { MenuProduct } from "./types";

/* Promoção do dia na página da loja e na sacola: o que cada pedaço da tela diz. Puro, sem tela. */

/** Vale para a loja toda (nenhuma seção nem produto escolhido) */
export const wholeStore = (d: Pick<Deal, "sections" | "productIds">) => !d.sections.length && !d.productIds.length;

type DealItem = Pick<MenuProduct, "id" | "section" | "priceType" | "measure" | "available" | "course" | "requiresPrescription" | "price" | "promoPrice" | "options">;
/** "Cada item por R$ X" */
export const eachPrice = (d: Deal) => d.discountType === "PRICE" && d.minQty === 1;

/** A promoção de que o item participa (null = nenhuma). Curso, remédio com receita e sob orçamento nunca entram */
export function dealFor(p: DealItem, deals: readonly Deal[] = []): Deal | null {
  if (!p.available || p.course || p.requiresPrescription) return null;
  return (
    deals.find(
      (d) =>
        inDeal(d, { productId: p.id, section: p.section, priceType: p.priceType, measure: p.measure }) &&
        // "cada item por R$ 20" num item de R$ 15 não dá nada. Com escolhas, a maior ainda pode ganhar
        (!eachPrice(d) || p.options.length > 0 || priceNow(p) > d.discountValue),
    ) ?? null
  );
}

/**
 * "Cada item por R$ X" já valendo: o preço do item com ela, para mostrar de/por (null = o preço mostrado não muda).
 * Só para a tela: quem cobra é a sacola, na linha da promoção. Com pedido mínimo não dá para prometer no item.
 */
export function dealPrice(p: DealItem, deals: readonly Deal[] = []): ShownPrice | null {
  const d = onlyPrice(deals);
  return d && d.discountValue < priceNow(p) && dealFor(p, [d]) ? { ...shownPrice(p), promoPrice: d.discountValue } : null;
}
/** A promoção "cada item por R$ X" que muda os preços da tela. Duas ao mesmo tempo não somam na sacola: aí nenhuma muda, e o item fica só com a etiqueta */
export function onlyPrice(deals: readonly Deal[] = []): Deal | null {
  const list = deals.filter((d) => eachPrice(d) && d.discountValue > 0 && !d.minTotal);
  return list.length === 1 ? list[0] : null;
}

/** Etiqueta do item: "Leve 2: R$ 5 OFF", "Leve 3, pague 2", "2 por R$ 70", "20% OFF a partir de R$ 50" */
export function dealTag(d: Pick<Deal, "minQty" | "each" | "discountType" | "discountValue" | "payQty" | "minTotal">, kind?: StoreKind): string {
  const value = dealValue(d, kind);
  const from = d.minTotal > 0 ? ` a partir de ${reais(d.minTotal)}` : "";
  if (d.discountType === "PAY" || (d.discountType === "PRICE" && d.minQty > 1)) return value + from;
  if (d.discountType === "DELIVERY") return (d.minQty > 1 ? `Leve ${d.minQty}: ${value.toLowerCase()}` : value) + from;
  const each = d.each && d.discountType === "FIXED";
  if (d.minQty > 1) return `${each ? "A cada" : "Leve"} ${d.minQty}: ${value}${from}`;
  return `${value}${each ? " em cada" : from ? "" : " na sacola"}${from}`;
}

const oneDay = (d: Pick<Deal, "startDay" | "endDay">) => Boolean(d.startDay) && d.startDay === d.endDay;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** O selo do cartão e, ao lado, quando ela vale. Num dia só, a data já é hoje: fica o horário, se tiver. `later`: ainda começa hoje; `ends`: a hora em que acaba, se for hoje */
export function hoje(d: Pick<Deal, "days" | "startDay" | "endDay" | "from" | "to">, later = false, ends: string | null = null): { badge: string; when: string | null } {
  if (later) return { badge: `Hoje às ${d.from}`, when: oneDay(d) ? null : dealWhen({ ...d, to: d.from }) };
  if (oneDay(d)) return { badge: "Só hoje", when: ends ? endsText(ends) : d.from === d.to ? null : `Das ${d.from} às ${d.to}` };
  // já começou: a hora que importa é a de acabar
  return ends ? { badge: endsText(ends), when: dealWhen({ ...d, to: d.from }) } : { badge: "Hoje", when: dealWhen(d) };
}

/** "R$ 5 OFF", "20% OFF" e "R$ 70" não quebram no meio da linha */
export const glue = (s: string) => s.replace(/(?:R\$ \d[\d.,]*|\d+%)(?: OFF)?/g, (v) => v.replace(/ /g, "\u00a0"));

export type DealProgress = { state: "idle" | "missing" | "applied" | "held"; text: string; have: number; need: number };

type Buying = { mode?: FulfillmentMode | null; kind?: StoreKind };

/** Entrega grátis que não tem taxa para tirar nesta sacola: por quê (null = tem) */
function noFeeText(fee: DealFee, { mode, kind }: Buying): string | null {
  const service = kind === "service";
  if (mode === "PICKUP") return service ? "Vale só para atendimento no seu endereço" : "Vale só para entrega";
  if (fee === null) return "A taxa do seu bairro é combinada com a loja";
  if (fee === 0) return service ? "O deslocamento no seu bairro já é grátis" : "A entrega no seu bairro já é grátis";
  if (fee === undefined) return mode ? "Escolha o bairro na sacola para usar" : null;
  return null;
}

/** Como está esta promoção na sacola: quanto falta, se já entrou, ou por que não entra */
export function dealProgress(d: Deal, lines: readonly CartLine[], totals: Pick<CartTotals, "deal" | "coupon" | "rewardStatus" | "dealFee">, buying: Buying = {}): DealProgress {
  const have = counted(d, lines).qty;
  const as = (state: DealProgress["state"], text = ""): DealProgress => ({ state, text, have, need: d.minQty });
  if (totals.deal?.id === d.id) return as("applied", totals.deal.delivery ? `${freeDeliveryName(buying.kind)} na sacola` : "Desconto aplicado na sacola");
  const prize = totals.rewardStatus === "OK";
  if (dealSaves(d, lines, totals.dealFee) > 0) {
    if (prize) return as("held", "Não soma com o prêmio do cartão");
    if (totals.deal) return as("held", "Outra promoção de hoje desconta mais");
    return as("held", totals.coupon?.gift ? "Não soma com o seu cupom" : "Seu cupom desconta mais");
  }
  if (!have || prize) return as("idle");
  const gap = dealGap(d, lines);
  const short = gap.items > 0 || gap.money > 0;
  const noFee = d.discountType === "DELIVERY" ? noFeeText(totals.dealFee, buying) : null;
  // falta só o bairro e ainda faltam itens: o que falta na sacola vem antes
  if (noFee && !(short && totals.dealFee === undefined)) return as("held", noFee);
  // preço especial que não baixaria estes itens: não manda pôr mais
  if (short && worthSet(d, lines, gap.items)) return as("missing", `${gap.items > 0 ? `${gap.items > 1 ? "Faltam" : "Falta"} ${gap.items}` : missingMoneyText(gap.money)} para ${dealGoal(d, buying.kind)}`);
  return as("idle");
}

type BagTotals = Pick<CartTotals, "coupon" | "rewardStatus" | "dealFee">;
/** Com cupom ou prêmio valendo a sacola não promete promoção, porque não somam */
const promises = (t: BagTotals) => t.rewardStatus !== "OK" && !t.coupon?.valid;

/** O que falta na sacola para a promoção mais perto de valer (é daqui que saem os itens que completam) */
export const bagGap = (deals: readonly Deal[] = [], lines: readonly CartLine[], totals: BagTotals, buying: Buying = {}): DealHint | null =>
  promises(totals) ? dealHint(deals, lines, totals.dealFee, buying.kind) : null;

/** Sacola: "Falta 1 de Pizza para ganhar R$ 5 OFF"; na entrega grátis já alcançada, o que ainda impede de saber a taxa */
export function bagHint(deals: readonly Deal[] = [], lines: readonly CartLine[], totals: BagTotals, buying: Buying = {}): string | null {
  const { mode, kind } = buying;
  const text = bagGap(deals, lines, totals, buying)?.text ?? null;
  const fee = totals.dealFee;
  if (text || !promises(totals) || mode !== "DELIVERY" || typeof fee === "number" || bestDeal(deals, lines, fee)) return text;
  // com uma taxa de mentira, a promoção de entrega valeria?
  if (!deals.some((d) => d.discountType === "DELIVERY" && dealSaves(d, lines, 1) > 0)) return null;
  const what = kind === "service" ? "o deslocamento" : "a entrega";
  if (fee === null) return `A taxa do seu bairro é combinada com a loja. Fale com ela sobre ${what} grátis.`;
  return `Escolha o bairro para saber se ${what} sai grátis`;
}

/** A promoção de agora some porque o pedido é para outro dia ou hora: diz quando ela vale (null = nada mudou) */
export function slotNote(today: readonly Deal[] = [], deals: readonly Deal[] = [], lines: readonly CartLine[], fee?: DealFee): string | null {
  if (bestDeal(deals, lines, fee)) return null;
  const lost = today.filter((d) => !deals.some((x) => x.id === d.id));
  const d = bestDeal(lost, lines, fee)?.deal ?? dealHint(lost, lines, fee)?.deal;
  return d ? `${d.title} vale ${lower(dealWhen(d))}. Nesse ${d.from === d.to ? "dia" : "horário"} ${d.discountType === "DELIVERY" ? "a taxa não sai grátis" : "o desconto não entra"}.` : null;
}
