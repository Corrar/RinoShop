"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { blockPurchaseInApp } from "@/lib/app-mode-server";
import { db } from "@/lib/db";
import { getPaymentProvider, paymentsUnavailable, settleTransaction, SettleError } from "@/lib/payments";
import type { ActionState } from "@/components/painel/action-state";

/** Transação da loja do usuário logado (nunca confia no id sozinho) */
async function ownedTransaction(id: string) {
  const { store } = await requireMerchant();
  const tx = typeof id === "string" && id ? await db.transaction.findFirst({ where: { id, storeId: store.id } }) : null;
  return { store, tx };
}

const backTo = (type: string) => (type === "SUBSCRIPTION" ? "/painel/plano?pago=1" : "/painel/destaques?pago=1");

/**
 * "Já paguei".
 * - Gateway: pergunta ao provedor; só libera quando ele disser PAID (o webhook também liquida).
 * - Demonstração (fora de produção): confirma na hora.
 * - PIX manual: registra o aviso e o admin libera ao ver o PIX cair na conta.
 */
export async function confirmPayment(id: string): Promise<ActionState> {
  const { tx } = await ownedTransaction(id);
  if (!tx) return { ok: false, message: "Cobrança não encontrada." };
  if (tx.status === "PAID") redirect(backTo(tx.type));
  if (tx.status !== "PENDING" || !tx.externalId) return { ok: false, message: "Esta cobrança não está mais aberta." };

  const provider = getPaymentProvider();
  let status = await provider.getChargeStatus(tx.externalId);
  if (status !== "PAID" && provider.confirmCharge) status = await provider.confirmCharge(tx.externalId);

  if (status === "PAID") {
    try {
      await settleTransaction(tx.id);
    } catch (e) {
      if (e instanceof SettleError) return { ok: false, message: e.message };
      throw e;
    }
    revalidatePath("/painel", "layout");
    redirect(backTo(tx.type));
  }
  if (status === "EXPIRED") return { ok: false, message: "Este código PIX venceu. Gere um novo código para pagar." };

  if (provider.name === "manual") {
    await db.transaction.updateMany({ where: { id: tx.id, status: "PENDING", claimedAt: null }, data: { claimedAt: new Date() } });
    revalidatePath(`/painel/pagamento/${tx.id}`);
    revalidatePath("/admin/financeiro");
    return {
      ok: true,
      message: "Aviso recebido! Assim que o PIX cair na conta do Vitraa, liberamos aqui — normalmente em poucas horas.",
    };
  }
  return {
    ok: false,
    message: "Ainda não recebemos a confirmação do banco. Aguarde alguns segundos e tente de novo.",
  };
}

/** Gera um novo código PIX para a mesma cobrança (quando o anterior venceu) */
export async function renewCharge(id: string): Promise<ActionState> {
  const { store, tx } = await ownedTransaction(id);
  if (!tx || tx.status !== "PENDING") return { ok: false, message: "Esta cobrança não está mais aberta." };
  const inApp = await blockPurchaseInApp();
  if (inApp) return inApp;
  const blocked = await paymentsUnavailable();
  if (blocked) return { ok: false, message: blocked };
  const charge = await getPaymentProvider().createCharge({
    amount: tx.amount,
    description: `Vitraa · ${tx.description} · ${store.name}`,
    reference: tx.id,
  });
  const done = await db.transaction.updateMany({
    where: { id: tx.id, status: "PENDING" },
    data: { externalId: charge.externalId },
  });
  if (done.count === 0) return { ok: false, message: "Esta cobrança não está mais aberta." };
  revalidatePath(`/painel/pagamento/${tx.id}`);
  return { ok: true };
}

/** Desiste do pagamento: cancela a cobrança e o destaque pendente */
export async function cancelPayment(id: string): Promise<ActionState> {
  const { tx } = await ownedTransaction(id);
  if (!tx || tx.status !== "PENDING") return { ok: false, message: "Esta cobrança não está mais aberta." };
  const cancelled = await db.$transaction(async (t) => {
    // condicional: se o admin confirmou o pagamento no mesmo instante, não cancela
    const r = await t.transaction.updateMany({ where: { id: tx.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    if (r.count === 0) return false;
    if (tx.promotionId)
      await t.promotion.updateMany({
        where: { id: tx.promotionId, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED" },
      });
    return true;
  });
  if (!cancelled) return { ok: false, message: "Esta cobrança acabou de mudar de situação. Atualize a página." };
  revalidatePath("/painel", "layout");
  redirect(tx.type === "SUBSCRIPTION" ? "/painel/plano" : "/painel/destaques");
}
