import type { CartLine, CartTotals, FulfillmentMode, PaymentMethod } from "@/lib/cart";
import { askText, bestDeal, buyPlan, buyText, counted, dealAsks, dealCond, dealGap, dealGoal, dealHasItems, dealHint, dealSaves, dealValue, dealWhen, getEach, getText, giftOff, inDeal, inGift, missingMoneyText, reais, sameItems, tierNow, worthSet, type Deal, type DealFee, type DealHint, type DealHow, type DealLine, type DealNames, type DealTerms } from "@/lib/deal";
import { pickPrice, priceNow } from "@/lib/deal-picks";
import { endsText } from "@/lib/deal-today";
import { shownPrice, type ShownPrice } from "@/lib/price-type";
import { freeDeliveryName, type StoreKind } from "@/lib/verticals";
import type { MenuProduct } from "./types";
import { unitSteps } from "./unit-path";

/* Promoção do dia na página da loja e na sacola: o que cada pedaço da tela diz. Puro, sem tela. */

/** Vale para a loja toda (nenhuma seção nem produto escolhido) */
export const wholeStore = (d: Pick<Deal, "sections" | "productIds">) => !d.sections.length && !d.productIds.length;

type DealItem = Pick<MenuProduct, "id" | "section" | "priceType" | "measure" | "monthly" | "available" | "course" | "requiresPrescription" | "price" | "promoPrice" | "options">;
/** "Cada item por R$ X" */
export const eachPrice = (d: Deal) => d.discountType === "PRICE" && d.minQty === 1;

const lineOf = (p: Pick<DealItem, "id" | "section" | "priceType" | "measure" | "monthly">) => ({ productId: p.id, section: p.section, priceType: p.priceType, measure: p.measure, monthly: p.monthly });
/** Curso, remédio com receita, sob orçamento e esgotado nunca entram em promoção */
const onSale = (p: DealItem) => p.available && !p.course && !p.requiresPrescription;

/** O papel do item na promoção: "buy" completa a compra, "get" é o que se leva com vantagem, "both" serve para os dois; null = não participa. Só "compre e leve" tem os dois lados */
export type DealRole = "buy" | "get" | "both" | null;
export function dealRole(p: DealItem, d: Deal): DealRole {
  if (!onSale(p)) return null;
  const [buy, get] = [inDeal(d, lineOf(p)), inGift(d, lineOf(p))];
  return buy && get ? "both" : buy ? "buy" : get ? "get" : null;
}
/** Os itens que o cliente compra para a promoção valer, na ordem do cardápio */
export const buyItems = <P extends DealItem>(d: Deal, products: readonly P[]): P[] => products.filter((p) => ["buy", "both"].includes(dealRole(p, d) ?? ""));
export type GiftItem<P> = { product: P; /** quanto custa hoje, sem a promoção */ was: number; /** por quanto sai na promoção (0 = grátis) */ now: number; /** tem tamanho ou escolha: os dois valores são "a partir de" */ from: boolean };
/** Compre e leve: os itens que dá para levar com vantagem, com o preço de hoje e o da promoção, na ordem do cardápio. Fica de fora o que não baixaria nada */
export const giftItems = <P extends DealItem>(d: Deal, products: readonly P[]): GiftItem<P>[] =>
  products.flatMap((product) => {
    const role = dealRole(product, d);
    if (role !== "get" && role !== "both") return [];
    const was = priceNow(product);
    const off = giftOff(d, was);
    return off > 0 ? [{ product, was, now: was - off, from: product.priceType === "FROM" || Boolean(shownPrice(product).max) }] : [];
  });
/** Tem na loja o que a promoção pede? Em "compre e leve", algo para comprar e algo para levar */
export const dealStands = (d: Deal, products: readonly DealItem[]) =>
  dealHasItems(d, products.filter(onSale)) && products.some((p) => dealFor(p, [d]) && (d.discountType !== "BUY" || ["get", "both"].includes(dealRole(p, d) ?? "")));

/** A promoção de que o item participa, comprando ou levando (null = nenhuma). Curso, remédio com receita e sob orçamento nunca entram */
export function dealFor(p: DealItem, deals: readonly Deal[] = []): Deal | null {
  if (!onSale(p)) return null;
  return (
    deals.find(
      (d) =>
        dealRole(p, d) !== null &&
        // água de R$ 2,50 em "leve por R$ 2,99" não ganha nada
        (dealRole(p, d) !== "get" || p.options.length > 0 || giftOff(d, priceNow(p)) > 0) &&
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
  const list = deals.filter((d) => eachPrice(d) && d.discountValue > 0 && !d.minTotal && !d.payWith.length && !d.receive);
  return list.length === 1 ? list[0] : null;
}

/** A promoção que o item mostra na lista. Valendo para a loja toda, a etiqueta em cada item não diz nada: só em "compre e leve" fica, e só em quem se leva */
export const menuDeal = (p: DealItem, deals: readonly Deal[] = []): Deal | null =>
  dealFor(p, deals.filter((d) => !wholeStore(d) || (d.discountType === "BUY" && !sameItems(d) && ["get", "both"].includes(dealRole(p, d) ?? ""))));

/**
 * Etiqueta do item: "Leve 2: R$ 5 OFF", "Leve 3, pague 2", "2 por R$ 70", "20% OFF a partir de R$ 50". Em "compre e leve",
 * quem se compra diz o que ganha ("Leve 1 suco por R$ 2,99") e quem se leva, a condição ("R$ 2,99 levando 1 de
 * Hambúrgueres"). `ready`: a compra já está na sacola, então é só levar
 */
export function dealTag(d: DealTerms, kind?: StoreKind, role?: DealRole, names?: DealNames, ready = false): string {
  const value = dealValue(d, kind);
  const cond = dealCond(d, kind);
  const from = (cond && ` ${cond}`) + (d.minTotal > 0 ? ` a partir de ${reais(d.minTotal)}` : "");
  if (d.discountType === "BUY" && !sameItems(d) && role) {
    const known = (s: string) => s.replace(" da lista", " da promoção");
    const free = d.getKind === "FREE";
    const how = value.replace(/^Compre e leve /, "");
    if (role === "buy") return (d.minQty > 1 ? `Compre ${d.minQty} e ${free ? "ganhe" : "leve"} ` : free ? "Ganhe " : "Leve ") + known(getText(d, names)) + (free ? "" : ` ${getEach(d, d.getQty)}`) + from;
    if (ready) return `Leve ${free ? "grátis" : how}${from}`;
    const buy = wholeStore(d) ? (d.minQty > 1 ? `outros ${d.minQty} itens` : "outro item") : known(buyText(d, names));
    return `${free ? "Grátis" : how.replace(/^(?:por|com) /, "")} levando ${buy}${from}`;
  }
  if (d.discountType === "BUY" || d.discountType === "TIERS") return value + from;
  if (d.discountType === "PAY" || (d.discountType === "PRICE" && d.minQty > 1)) return value + from;
  if (d.discountType === "DELIVERY") return (d.minQty > 1 ? `Leve ${d.minQty}: ${value.toLowerCase()}` : value) + from;
  const each = d.each && d.discountType === "FIXED";
  if (d.minQty > 1) return `${each ? "A cada" : "Leve"} ${d.minQty}: ${value}${from}`;
  return `${value}${each ? " em cada" : from ? "" : " na sacola"}${from}`;
}

const oneDay = (d: Pick<Deal, "startDay" | "endDay">) => Boolean(d.startDay) && d.startDay === d.endDay;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** O selo do cartão e, ao lado, quando ela vale. Num dia só, a data já é hoje: fica o horário, se tiver. `later`: ainda começa hoje; `ends`: a hora em que acaba, se for hoje */
/** A de amanhã, no cartão: { badge: "Amanhã", when: "Toda terça" } */
export function amanha(d: Pick<Deal, "days" | "startDay" | "endDay" | "from" | "to">): { badge: string; when: string | null } {
  const badge = d.from === d.to ? "Amanhã" : `Amanhã às ${d.from}`;
  return oneDay(d) ? { badge: d.from === d.to ? "Só amanhã" : badge, when: null } : { badge, when: dealWhen({ ...d, to: d.from }) };
}

export function hoje(d: Pick<Deal, "days" | "startDay" | "endDay" | "from" | "to">, later = false, ends: string | null = null): { badge: string; when: string | null } {
  if (later) return { badge: `Hoje às ${d.from}`, when: oneDay(d) ? null : dealWhen({ ...d, to: d.from }) };
  if (oneDay(d)) return { badge: "Só hoje", when: ends ? endsText(ends) : d.from === d.to ? null : `Das ${d.from} às ${d.to}` };
  // já começou: a hora que importa é a de acabar
  return ends ? { badge: endsText(ends), when: dealWhen({ ...d, to: d.from }) } : { badge: "Hoje", when: dealWhen(d) };
}

/** "R$ 5 OFF", "20% OFF", "R$ 70" e "500 ml" não quebram no meio da linha */
export const glue = (s: string) => s.replace(/(?:R\$ \d[\d.,]*|\d+%)(?: OFF)?|\d[\d.,]* (?:ml|l|kg|g|cm)\b/gi, (v) => v.replace(/ /g, "\u00a0"));

export type DealProgress = {
  state: "idle" | "missing" | "applied" | "held";
  text: string;
  /** risquinhos: quantos itens já tem e quantos precisa */
  have: number;
  need: number;
  /** faixas: quanto do caminho até a próxima, de 0 a 1 (null = sem barra) */
  bar: number | null;
  /** o desconto já entrou, e isto ainda dá para ganhar */
  next: string | null;
  /** compre e leve: a compra está feita, falta escolher o que se leva */
  gift: boolean;
};

/** Faixas: quanto do caminho até a próxima já foi, de 0 a 1 (null = não há próxima, ou não é promoção de faixas) */
export function tierBar(d: Deal, lines: readonly DealLine[]): number | null {
  const next = d.discountType === "TIERS" ? tierNow(d, lines).next : null;
  if (!next) return null;
  const { qty, value } = counted(d, lines);
  return Math.min(1, (next.tier.by === "QTY" ? qty : value) / next.tier.from);
}

/** `payment`: a forma escolhida na sacola (ctx.payment); `names`: dealNames(products), para as frases dizerem o item */
type Buying = { mode?: FulfillmentMode | null; payment?: PaymentMethod | null; kind?: StoreKind; names?: DealNames };
const howOf = (b: Buying): DealHow => ({ payment: b.payment ?? null, mode: b.mode ?? null });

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
  const both = d.discountType === "BUY" && !sameItems(d);
  const gifts = both ? lines.reduce((n, l) => n + (inGift(d, l) && !inDeal(d, l) ? l.qty : 0), 0) : 0;
  const have = both ? Math.min(d.minQty, counted(d, lines).qty) + Math.min(d.getQty, gifts) : counted(d, lines).qty;
  // compre e leve conta a compra e o que se leva
  const need = d.discountType === "BUY" ? d.minQty + (both ? d.getQty : 1) : d.minQty;
  const hint = d.discountType === "BUY" || d.discountType === "TIERS" ? dealHint([d], lines, totals.dealFee, buying.kind, undefined, buying.names) : null;
  const as = (state: DealProgress["state"], text = "", o: Partial<DealProgress> = {}): DealProgress => ({ state, text, have, need, bar: null, next: null, gift: false, ...o });
  if (totals.deal?.id === d.id) return as("applied", totals.deal.delivery ? `${freeDeliveryName(buying.kind)} na sacola` : "Desconto aplicado na sacola", { next: hint?.text ?? null, bar: tierBar(d, lines), gift: Boolean(hint?.gift) });
  const prize = totals.rewardStatus === "OK";
  const saves = dealSaves(d, lines, totals.dealFee);
  if (saves > 0) {
    const asks = dealAsks(d, howOf(buying));
    if (asks.length && !prize) return as("held", askText({ deal: d, saves, asks }, lines, buying.kind, buying.names));
    if (prize) return as("held", "Não soma com o prêmio do cartão");
    if (totals.deal) return as("held", "Outra promoção de hoje desconta mais");
    return as("held", totals.coupon?.gift ? "Não soma com o seu cupom" : "Seu cupom desconta mais");
  }
  if (!have || prize) return as("idle");
  if (d.discountType === "BUY" || d.discountType === "TIERS") return hint ? as("missing", hint.text, { bar: tierBar(d, lines), gift: hint.gift > 0 }) : as("idle");
  const gap = dealGap(d, lines);
  const short = gap.items > 0 || gap.money > 0;
  const noFee = d.discountType === "DELIVERY" ? noFeeText(totals.dealFee, buying) : null;
  // falta só o bairro e ainda faltam itens: o que falta na sacola vem antes
  if (noFee && !(short && totals.dealFee === undefined)) return as("held", noFee);
  // preço especial que não baixaria estes itens: não manda pôr mais
  if (short && worthSet(d, lines, gap.items)) return as("missing", `${gap.items > 0 ? `${gap.items > 1 ? "Faltam" : "Falta"} ${gap.items}` : missingMoneyText(gap.money)} para ${dealGoal(d, buying.kind)}`);
  return as("idle");
}

type BagTotals = Pick<CartTotals, "coupon" | "rewardStatus" | "dealFee" | "dealAsk">;
/** Com cupom ou prêmio valendo a sacola não promete promoção, porque não somam */
const promises = (t: BagTotals) => t.rewardStatus !== "OK" && !t.coupon?.valid;

/** O que falta na sacola para a promoção mais perto de valer (é daqui que saem os itens que completam) */
export function bagGap(deals: readonly Deal[] = [], lines: readonly DealLine[], totals: BagTotals, buying: Buying = {}): DealHint | null {
  if (!promises(totals)) return null;
  const hint = dealHint(deals, lines, totals.dealFee, buying.kind, howOf(buying), buying.names);
  // só falta pagar ou receber do jeito de outra promoção: isso vem antes de pôr mais itens, menos do que já dá para levar com vantagem
  return totals.dealAsk && !hint?.gift ? null : hint;
}

/** Sacola: "Falta 1 de Pizza para ganhar R$ 5 OFF"; na entrega grátis já alcançada, o que ainda impede de saber a taxa */
export function bagHint(deals: readonly Deal[] = [], lines: readonly CartLine[], totals: BagTotals, buying: Buying = {}): string | null {
  const { mode, kind } = buying;
  const text = bagGap(deals, lines, totals, buying)?.text ?? null;
  // a sacola já cumpre a promoção: falta só pagar ou receber do jeito dela
  if (!text && promises(totals) && totals.dealAsk) return askText(totals.dealAsk, lines, kind, buying.names);
  const fee = totals.dealFee;
  if (text || !promises(totals) || mode !== "DELIVERY" || typeof fee === "number" || bestDeal(deals, lines, fee)) return text;
  // com uma taxa de mentira, a promoção de entrega valeria?
  if (!deals.some((d) => d.discountType === "DELIVERY" && dealSaves(d, lines, 1) > 0)) return null;
  const what = kind === "service" ? "o deslocamento" : "a entrega";
  if (fee === null) return `A taxa do seu bairro é combinada com a loja. Fale com ela sobre ${what} grátis.`;
  return `Escolha o bairro para saber se ${what} sai grátis`;
}

/** O que já sai com vantagem em cada linha da sacola ("compre e leve" aplicado): posição da linha → unidades e centavos. Só para mostrar: o total vem de computeTotals */
export function giftLines(deals: readonly Deal[] = [], lines: readonly CartLine[], totals: Pick<CartTotals, "deal">): Map<string, { qty: number; off: number }> {
  const d = deals.find((x) => x.id === totals.deal?.id);
  return new Map(d?.discountType === "BUY" ? buyPlan(d, lines).gifts.map((g) => [lines[g.line].key, { qty: g.qty, off: g.off }]) : []);
}

/** Cada linha com vantagem, em palavras: "Sai por R$ 2,99", "1 sai grátis", "Sai com 50% OFF" */
export function giftMarks(deals: readonly Deal[] = [], lines: readonly CartLine[], totals: Pick<CartTotals, "deal">): Map<string, string> {
  const d = deals.find((x) => x.id === totals.deal?.id);
  const out = new Map<string, string>();
  for (const [key, { qty, off }] of giftLines(deals, lines, totals)) {
    const l = lines.find((x) => x.key === key);
    if (!d || !l || off <= 0) continue;
    const base = Math.round(l.lineTotal / l.qty) - (l.extras ?? 0);
    // com o teto, sai menos do que a porcentagem diz
    const full = d.getKind === "PERCENT" && off < qty * giftOff(d, base);
    const what = d.getKind === "FREE" ? "grátis" : d.getKind === "PRICE" ? `por ${reais(d.discountValue)}` : d.getKind === "FIXED" || full ? `com ${reais(full ? off : d.discountValue)} OFF` : `com ${d.discountValue}% OFF`;
    out.set(key, `${qty < l.qty ? `${qty} ${qty > 1 ? "saem" : "sai"}` : "Sai"} ${what}${l.extras && (d.getKind === "FREE" || d.getKind === "PRICE") ? " + adicionais" : ""}`);
  }
  return out;
}

/** Compra feita: o passo de levar outro item com vantagem (null = nada a levar, ou outro desconto vale mais) */
export function giftStep(deals: readonly Deal[] = [], lines: readonly DealLine[], totals: BagTotals, buying: Buying = {}): DealHint | null {
  const hint = deals.length ? bagGap(deals, lines, totals, buying) : null;
  return hint && hint.gift > 0 && !sameItems(hint.deal) ? hint : null;
}

/** O preço deste item se ele for para a sacola agora, com a compra já feita (null = o de sempre). Falta pagar ou receber do jeito da promoção: não promete */
export const giftPrice = (p: DealItem, deals: readonly Deal[] = [], lines: readonly DealLine[], totals: BagTotals, buying: Buying = {}): ShownPrice | null => stepPrice(p, giftStep(deals, lines, totals, buying), lines, buying);
export function stepPrice(p: DealItem, step: DealHint | null, lines: readonly DealLine[], buying: Buying = {}): ShownPrice | null {
  if (!step || dealAsks(step.deal, howOf(buying)).length || !["get", "both"].includes(dealRole(p, step.deal) ?? "")) return null;
  const now = pickPrice(step, p, lines);
  return now < priceNow(p) ? { ...shownPrice(p), promoPrice: now } : null;
}

/** Quanto a conta sobe com estes itens a mais, já com a promoção do dia de antes e a de depois */
export function addCost(deals: readonly Deal[] = [], bag: readonly DealLine[], extra: readonly DealLine[], fee: DealFee, how: DealHow): number {
  const off = (lines: readonly DealLine[]) => bestDeal(deals, lines, fee, how)?.saves ?? 0;
  return extra.reduce((n, l) => n + l.lineTotal, 0) - Math.max(0, off([...bag, ...extra]) - off(bag));
}

/** Dá para pôr na sacola com um toque? Só a escolha obrigatória abre a ficha: adicional opcional fica de fora */
export const oneTap = (p: Pick<MenuProduct, "options" | "questions" | "asks" | "measure" | "requiresPrescription">): boolean =>
  !p.options.some((g) => !g.fixed && g.min > 0) && !unitSteps(p.options).length && !p.questions.length && !p.asks.length && !p.measure && !p.requiresPrescription;

/** No botão da forma de pagamento: o que ela tira por causa da promoção ("−R$ 2,05"). null = nada, ou o cupom desconta mais */
export function payPerk(pay: PaymentMethod, deals: readonly Deal[] = [], lines: readonly DealLine[], totals: Pick<CartTotals, "coupon" | "rewardStatus" | "dealFee">, mode: FulfillmentMode | null): string | null {
  const c = totals.coupon?.valid ? totals.coupon : null;
  if (totals.rewardStatus === "OK" || c?.gift) return null;
  const best = bestDeal(deals, lines, totals.dealFee, { payment: pay, mode });
  return best?.deal.payWith.length && best.saves > (c ? c.discount + c.deliveryDiscount : 0) ? `−${reais(best.saves)}` : null;
}

/** A promoção de agora some porque o pedido é para outro dia ou hora: diz quando ela vale (null = nada mudou) */
export function slotNote(today: readonly Deal[] = [], deals: readonly Deal[] = [], lines: readonly CartLine[], fee?: DealFee): string | null {
  if (bestDeal(deals, lines, fee)) return null;
  const lost = today.filter((d) => !deals.some((x) => x.id === d.id));
  const d = bestDeal(lost, lines, fee)?.deal ?? dealHint(lost, lines, fee)?.deal;
  return d ? `${d.title} vale ${lower(dealWhen(d))}. Nesse ${d.from === d.to ? "dia" : "horário"} ${d.discountType === "DELIVERY" ? "a taxa não sai grátis" : "o desconto não entra"}.` : null;
}
