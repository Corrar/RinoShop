"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPaymentProvider, settleTransaction } from "@/lib/payments";
import type { ActionState } from "@/components/painel/action-state";

/** Transação PENDENTE da loja do usuário logado (nunca confia no id sozinho) */
async function ownedPendingTransaction(id: string) {
  const { store } = await requireMerchant();
  const tx = await db.transaction.findFirst({ where: { id, storeId: store.id } });
  return { store, tx };
}

const backTo = (type: string) => (type === "SUBSCRIPTION" ? "/painel/plano?pago=1" : "/painel/destaques?pago=1");

/**
 * "Já paguei": pergunta ao provedor se o PIX foi pago. No modo mock, confirma na hora.
 * Com gateway real, só libera quando o gateway responder PAID (o webhook também liquida).
 */
export async function confirmPayment(id: string): Promise<ActionState> {
  const { tx } = await ownedPendingTransaction(id);
  if (!tx) return { ok: false, message: "Cobrança não encontrada." };
  if (tx.status === "PAID") redirect(backTo(tx.type));
  if (tx.status !== "PENDING" || !tx.externalId) return { ok: false, message: "Esta cobrança não está mais aberta." };

  const provider = getPaymentProvider();
  let status = await provider.getChargeStatus(tx.externalId);
  if (status !== "PAID" && provider.confirmCharge) status = await provider.confirmCharge(tx.externalId);

  if (status === "PAID") {
    await settleTransaction(tx.id);
    revalidatePath("/painel", "layout");
    redirect(backTo(tx.type));
  }
  if (status === "EXPIRED") return { ok: false, message: "Este código PIX venceu. Gere um novo código para pagar." };
  return {
    ok: false,
    message: "Ainda não recebemos a confirmação do banco. Aguarde alguns segundos e tente de novo.",
  };
}

/** Gera um novo código PIX para a mesma cobrança (quando o anterior venceu) */
export async function renewCharge(id: string) {
  const { store, tx } = await ownedPendingTransaction(id);
  if (!tx || tx.status !== "PENDING") return { ok: false, message: "Esta cobrança não está mais aberta." };
  const charge = await getPaymentProvider().createCharge({
    amount: tx.amount,
    description: `RinoShop · ${tx.description} · ${store.name}`,
    reference: tx.id,
  });
  await db.transaction.update({ where: { id: tx.id }, data: { externalId: charge.externalId } });
  revalidatePath(`/painel/pagamento/${tx.id}`);
  return { ok: true };
}

/** Desiste do pagamento: cancela a cobrança e o destaque pendente */
export async function cancelPayment(id: string) {
  const { tx } = await ownedPendingTransaction(id);
  if (!tx || tx.status !== "PENDING") return { ok: false, message: "Esta cobrança não está mais aberta." };
  await db.$transaction(async (t) => {
    await t.transaction.update({ where: { id: tx.id }, data: { status: "CANCELLED" } });
    if (tx.promotionId)
      await t.promotion.updateMany({
        where: { id: tx.promotionId, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED" },
      });
  });
  revalidatePath("/painel", "layout");
  redirect(tx.type === "SUBSCRIPTION" ? "/painel/plano" : "/painel/destaques");
}
