import "server-only";
import { parsePayments, paymentRefused } from "./cart";
import { db } from "./db";
import { dealCond, parsePayWith } from "./deal";
import { changeForProblem, isPayWay, type PayWay } from "./door-payment-text";
import { retryLockConflict } from "./lock-retry";
import { workingStaff } from "./store-team";

/**
 * Na porta, o cliente resolveu pagar de outro jeito. Quem entrega troca a forma; o total não muda e nada aqui marca o
 * pedido como pago: o Pix continua sendo confirmado pela loja.
 */
export class DoorPaymentError extends Error {}

const NOT_YOURS = "Esta entrega não está mais com você.";
const CLAIMED = "O cliente já avisou que pagou. Fale com a loja.";
const PAID = "A loja já confirmou o pagamento. Fale com ela.";

type Payable = { status: string; payment: string | null; total: number; paidAt: Date | null; pixClaimedAt: Date | null; deal: { payWith: unknown } | null };

/** Por que este pedido não troca mais de forma; null = pode */
function blocked(o: Payable): string | null {
  if (o.status !== "READY") return "Dá para mudar o pagamento depois de sair para a entrega.";
  if (o.paidAt) return PAID;
  if (o.pixClaimedAt) return CLAIMED;
  // pedido só de orçamento, ou coberto por prêmio: não há cobrança combinada para trocar
  if (!isPayWay(o.payment)) return "O pagamento deste pedido é combinado com a loja. Fale com ela.";
  return o.total > 0 ? null : "Este pedido não tem valor a cobrar.";
}

/** O desconto do pedido não vale nesta forma? O total não muda na porta, então a troca é recusada. Promoção apagada não prende */
function dealRefuses(o: Payable, to: PayWay): string | null {
  const payWith = parsePayWith(o.deal?.payWith);
  if (to === o.payment || !payWith.length || payWith.includes(to)) return null;
  return `O desconto deste pedido só vale ${dealCond({ payWith, receive: "" })}. Fale com a loja.`;
}

/** Formas que o entregador pode escolher agora, com a atual; null = não dá para mudar */
export function doorPays(o: Payable, storePayments: string | null): PayWay[] | null {
  if (blocked(o)) return null;
  const pays = parsePayments(storePayments).filter((p) => !dealRefuses(o, p));
  // sem outra forma, só o dinheiro ainda muda: o troco
  return pays.some((p) => p !== o.payment || p === "CASH") ? pays : null;
}

/** Por que falta uma forma que a loja aceita: o entregador precisa saber o que dizer na porta. null = não falta */
export function doorPaysNote(o: Payable, storePayments: string | null): string | null {
  if (blocked(o)) return null;
  return parsePayments(storePayments).map((p) => dealRefuses(o, p)).find(Boolean) ?? null;
}

/**
 * Troca a forma, com o pedido travado: concluir, cancelar, "Já paguei", confirmar o Pix, pesar e trocar de entregador
 * entram antes ou depois. `changed`: a forma mudou agora (só então a loja é avisada). Repetir igual não é erro.
 */
export async function changeDoorPayment(userId: string, orderId: string, to: PayWay, changeFor: number | null, now = new Date()): Promise<{ changed: boolean }> {
  return retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      const o = await tx.order.findFirst({
        where: { id: orderId, channel: "APP", mode: "DELIVERY", status: { in: ["ACCEPTED", "READY"] }, courier: { userId, role: "COURIER", ...workingStaff(now) } },
        select: { status: true, payment: true, changeFor: true, total: true, paidAt: true, pixClaimedAt: true, courierId: true, deal: { select: { payWith: true } }, store: { select: { payments: true, pixKey: true } } },
      });
      if (!o) throw new DoorPaymentError(NOT_YOURS);
      const cash = to === "CASH" ? changeFor || null : null;
      const changed = o.payment !== to;
      // o segundo toque igual acha tudo gravado (troco só existe no dinheiro)
      if (o.status === "READY" && !changed && (to !== "CASH" || o.changeFor === cash)) return { changed: false };
      const why = blocked(o);
      if (why) throw new DoorPaymentError(why);
      const accepted = parsePayments(o.store.payments);
      if (!accepted.includes(to)) throw new DoorPaymentError(paymentRefused(accepted));
      const refused = dealRefuses(o, to);
      if (refused) throw new DoorPaymentError(refused);
      const wrong = changeForProblem(cash, o.total);
      if (wrong) throw new DoorPaymentError(wrong);
      await tx.order.update({
        where: { id: orderId },
        data: {
          payment: to,
          changeFor: cash,
          // a chave da loja de agora, congelada como no envio do pedido; fora do Pix, o código some da tela do cliente
          ...(changed ? { pixKey: to === "PIX" ? o.store.pixKey : null, payFrom: o.payment, payChangedAt: now, payChangedById: o.courierId } : {}),
        },
      });
      return { changed };
    }),
  );
}
