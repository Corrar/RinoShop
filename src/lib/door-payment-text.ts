import { CHANGE_FOR_MAX, CHANGE_FOR_WRONG, type PaymentMethod } from "./cart";
import { money } from "./format";

/** Cliente mudou a forma de pagamento na entrega: tipos e textos, sem servidor. Nada aqui diz que o pedido foi pago */

export type PayWay = PaymentMethod;
export const PAY_WAYS = ["PIX", "CARD", "CASH"] as const satisfies readonly PayWay[];
export const isPayWay = (p: unknown): p is PayWay => PAY_WAYS.some((x) => x === p);

/** no meio da frase: "de dinheiro para Pix" */
export const PAY_WORD: Record<PayWay, string> = { PIX: "Pix", CARD: "cartão", CASH: "dinheiro" };

/** `changeFor`: "troco para", em centavos; só em CASH. null = sem troco */
export type DoorPaymentInput = { orderId: string; to: PayWay; changeFor?: number | null };

/** O que o cliente recebe. `at`: ISO da última troca; `from`: a forma que valia antes dela */
export type PayChange = { from: PayWay; at: string };
/** O que a loja recebe. `by`: o nome que ela deu ao entregador */
export type BoardPayChange = PayChange & { by: string };

/** "de dinheiro para Pix" */
export const payChangeText = (from: PayWay, to: PayWay) => `de ${PAY_WORD[from]} para ${PAY_WORD[to]}`;

/** Avisos da janela do entregador, por forma */
export const PAY_HINT: Record<PayWay, string> = {
  PIX: "A loja confirma se caiu. Se estiver em dúvida, fale com ela antes de entregar.",
  CARD: "Só se você estiver com a maquininha da loja.",
  CASH: "Pergunte se o cliente precisa de troco.",
};

/** O troco digitado serve? A regra do carrinho: não pode ser menor que o total. null = serve */
export function changeForProblem(changeFor: number | null | undefined, total: number): string | null {
  if (changeFor === null || changeFor === undefined || changeFor === 0) return null;
  if (!Number.isInteger(changeFor) || changeFor < 0 || changeFor > CHANGE_FOR_MAX) return CHANGE_FOR_WRONG;
  return changeFor < total ? `O troco precisa ser para um valor maior que ${money(total)}.` : null;
}

/** Quanto levar de volta ao cliente, em centavos; 0 = nada */
export const changeBack = (changeFor: number | null | undefined, total: number): number => (changeFor && changeFor > total ? changeFor - total : 0);

/** A troca gravada no pedido; null = não houve */
export const payChangeOf = (o: { payFrom: string | null; payChangedAt: Date | null }): PayChange | null =>
  isPayWay(o.payFrom) && o.payChangedAt ? { from: o.payFrom, at: o.payChangedAt.toISOString() } : null;
