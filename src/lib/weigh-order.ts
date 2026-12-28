import { orderTotalText } from "./price-type";
import { AMOUNT_MAX, amountText, measureOption, measuredPrice, isMeasurePart, needsWeighing, UNIT, type ItemMeasure, type MeasureUnit } from "./measure";
import type { ChosenOption } from "./cart";

/**
 * Pesar (ou medir) um pedido: refaz a linha, o subtotal, o desconto e o total com a quantidade de
 * verdade. Regras puras; quem trava, confere e grava é weighOrder, em lib/orders.ts.
 */

/** maior peso que a loja informa: o cliente pede até AMOUNT_MAX e o real pode passar */
export const WEIGHT_MAX = AMOUNT_MAX * 2;
/** o maior valor de um pedido (o mesmo teto do total que a sacola manda) */
export const ORDER_VALUE_MAX = 1_000_000_00;

/** "por kg", "por 100 g", "por hora" */
export const soldByText = (unit: MeasureUnit) => `por ${UNIT[unit].short.slice(1)}`;

/**
 * O desconto combinado na hora do pedido, para refazer a conta depois de pesar: `pct`% dos itens, até `max`.
 * Fica gravado no pedido porque a loja pode mudar ou apagar o cupom no meio do caminho.
 * Valor fixo (cupom em reais, prêmio em reais ou produto) é 100% até o valor dele.
 * `except`: centavos do pedido que ficam fora da conta (itens que não participam da promoção do dia).
 */
export type AgreedOff = { pct: number; max?: number; except?: number };

export function readAgreedOff(raw: unknown): AgreedOff | null {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || typeof o.pct !== "number" || !(o.pct >= 0 && o.pct <= 100)) return null;
  return { pct: o.pct, ...(typeof o.max === "number" && o.max >= 0 ? { max: o.max } : {}), ...(typeof o.except === "number" && o.except > 0 ? { except: o.except } : {}) };
}

/** Quanto este desconto tira de `subtotal` (a mesma conta do cupom e do prêmio) */
export const agreedOffValue = (off: AgreedOff, subtotal: number) => Math.max(0, Math.min(subtotal, Math.round((Math.max(0, subtotal - (off.except ?? 0)) * off.pct) / 100), off.max ?? Infinity));

type Money = { subtotal: number; discount: number; loyaltyDiscount: number; deliveryCharged: number | null; total: number };

/**
 * Valores do pedido com um novo subtotal. A entrega (e o cupom de frete) não muda, e o cupom ou o prêmio
 * continua valendo mesmo que o peso tenha caído abaixo do mínimo dele.
 */
export function repriceOrder(o: Money, subtotal: number, off: AgreedOff | null): Omit<Money, "deliveryCharged"> {
  const fee = o.deliveryCharged ?? 0;
  const onItems = Math.max(0, Math.min(o.discount, o.subtotal - (o.total - fee)));
  const next = onItems > 0 ? (off ? agreedOffValue(off, subtotal) : Math.min(onItems, subtotal)) : 0;
  return {
    subtotal,
    discount: o.discount - onItems + next,
    loyaltyDiscount: o.loyaltyDiscount > 0 ? next : 0,
    total: subtotal - next + fee,
  };
}

/** O item com a quantidade de verdade: preço, a escolha "2,15 kg (pediu 2 kg)" e a medida já pesada */
export function weighItem(i: { options: readonly ChosenOption[]; measure: ItemMeasure }, amount: number): { unitPrice: number; options: ChosenOption[]; measure: ItemMeasure } {
  const measure: ItemMeasure = { ...i.measure, amount, done: true };
  const picked = i.options.filter((o) => !isMeasurePart(o.id));
  return { unitPrice: measuredPrice(measure.rate, picked, amount), options: [measureOption(measure), ...picked], measure };
}

type Line = { name: string; qty: number; unitPrice: number; priceType?: string | null; measure?: ItemMeasure | null };

/**
 * "2,15 kg, total R$ 218,50" para o aviso do cliente; com mais de um item, cada um com o nome.
 * null = nada neste pedido passou pela balança (ou ainda falta pesar).
 */
export function weighedText(o: { items: readonly Line[]; total: number; mode?: string | null; deliveryCharged?: number | null }): string | null {
  const done = o.items.filter((i) => i.measure?.weigh && i.measure.done);
  if (!done.length || needsWeighing(o.items)) return null;
  const all = done.map((i) => (done.length > 1 ? `${i.name} ${amountText(i.measure!.unit, i.measure!.amount)}` : amountText(i.measure!.unit, i.measure!.amount)));
  const shown = all.length > 4 ? [...all.slice(0, 3), `mais ${all.length - 3} itens`] : all;
  const fee = o.mode === "DELIVERY" && o.deliveryCharged == null ? " + entrega a combinar" : "";
  return `${shown.join(", ")}, total ${orderTotalText(o)}${fee}`;
}

/** Nome do item nas listas curtas, que não mostram as escolhas: "Bolo de chocolate (2 kg)" */
export const nameWithAmount = (i: { name: string; measure?: ItemMeasure | null }) => (i.measure ? `${i.name} (${amountText(i.measure.unit, i.measure.amount)})` : i.name);
