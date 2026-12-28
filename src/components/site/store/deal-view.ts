import type { CartLine, CartTotals } from "@/lib/cart";
import { bestDeal, counted, dealHint, dealSaves, dealValue, dealWhen, inDeal, type Deal } from "@/lib/deal";
import type { MenuProduct } from "./types";

/* Promoção do dia na página da loja e na sacola: o que cada pedaço da tela diz. Puro, sem tela. */

/** Vale para a loja toda (nenhuma seção nem produto escolhido) */
export const wholeStore = (d: Pick<Deal, "sections" | "productIds">) => !d.sections.length && !d.productIds.length;

/** A promoção de que o item participa (null = nenhuma). Curso, remédio com receita e sob orçamento nunca entram */
export function dealFor(p: Pick<MenuProduct, "id" | "section" | "priceType" | "available" | "course" | "requiresPrescription">, deals: readonly Deal[] = []): Deal | null {
  if (!p.available || p.course || p.requiresPrescription) return null;
  return deals.find((d) => inDeal(d, { productId: p.id, section: p.section, priceType: p.priceType })) ?? null;
}

/** Etiqueta do item: "Leve 2: R$ 5 OFF" */
export function dealTag(d: Pick<Deal, "minQty" | "each" | "discountType" | "discountValue">): string {
  const each = d.each && d.discountType === "FIXED";
  if (d.minQty > 1) return `${each ? "A cada" : "Leve"} ${d.minQty}: ${dealValue(d)}`;
  return `${dealValue(d)} ${each ? "em cada" : "na sacola"}`;
}

const oneDay = (d: Pick<Deal, "startDay" | "endDay">) => Boolean(d.startDay) && d.startDay === d.endDay;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** O selo do cartão e, ao lado, quando ela vale. Num dia só, a data já é hoje: fica o horário, se tiver. `later`: ainda começa hoje */
export function hoje(d: Pick<Deal, "days" | "startDay" | "endDay" | "from" | "to">, later = false): { badge: string; when: string | null } {
  if (later) return { badge: `Hoje às ${d.from}`, when: oneDay(d) ? null : dealWhen({ ...d, to: d.from }) };
  if (!oneDay(d)) return { badge: "Hoje", when: dealWhen(d) };
  return { badge: "Só hoje", when: d.from === d.to ? null : `Das ${d.from} às ${d.to}` };
}

/** "R$ 5 OFF" e "20% OFF" não quebram no meio da linha */
export const glue = (s: string) => s.replace(/(?:R\$ [\d.,]+|\d+%) OFF/g, (v) => v.replace(/ /g, "\u00a0"));

export type DealProgress = { state: "idle" | "missing" | "applied" | "held"; text: string; have: number; need: number };

/** Como está esta promoção na sacola: quanto falta, se já entrou, ou por que vale outro desconto */
export function dealProgress(d: Deal, lines: readonly CartLine[], totals: Pick<CartTotals, "deal" | "coupon" | "rewardStatus">): DealProgress {
  const have = counted(d, lines).qty;
  const as = (state: DealProgress["state"], text = ""): DealProgress => ({ state, text, have, need: d.minQty });
  if (totals.deal?.id === d.id) return as("applied", "Desconto aplicado na sacola");
  const prize = totals.rewardStatus === "OK";
  if (dealSaves(d, lines) > 0) {
    if (prize) return as("held", "Não soma com o prêmio do cartão");
    if (totals.deal) return as("held", "Outra promoção de hoje desconta mais");
    return as("held", totals.coupon?.gift ? "Não soma com o seu cupom" : "Seu cupom desconta mais");
  }
  const missing = d.minQty - have;
  if (have > 0 && missing > 0 && !prize) return as("missing", `${missing > 1 ? "Faltam" : "Falta"} ${missing} para ganhar ${dealValue(d)}`);
  return as("idle");
}

/** Sacola: "Falta 1 de Pizza para ganhar R$ 5 OFF". Com cupom ou prêmio valendo não promete, porque não somam */
export const bagHint = (deals: readonly Deal[] = [], lines: readonly CartLine[], totals: Pick<CartTotals, "coupon" | "rewardStatus">): string | null =>
  totals.rewardStatus === "OK" || totals.coupon?.valid ? null : (dealHint(deals, lines)?.text ?? null);

/** A promoção de agora some porque o pedido é para outro dia ou hora: diz quando ela vale (null = nada mudou) */
export function slotNote(today: readonly Deal[] = [], deals: readonly Deal[] = [], lines: readonly CartLine[]): string | null {
  if (bestDeal(deals, lines)) return null;
  const lost = today.filter((d) => !deals.some((x) => x.id === d.id));
  const d = bestDeal(lost, lines)?.deal ?? dealHint(lost, lines)?.deal;
  return d ? `${d.title} vale ${lower(dealWhen(d))}. Nesse ${d.from === d.to ? "dia" : "horário"} o desconto não entra.` : null;
}
