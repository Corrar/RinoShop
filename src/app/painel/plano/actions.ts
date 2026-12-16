"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { freePlanId, getPaymentProvider, paymentsUnavailable } from "@/lib/payments";
import { getSettings } from "@/lib/settings";
import { blockPurchaseInApp } from "@/lib/app-mode-server";

/** Inicia a assinatura de um plano pago: cria a cobrança PIX e leva para o pagamento. */
export async function subscribeToPlan(planId: string) {
  const { store } = await requireMerchant();
  // app da Play Store: sem compra de plano dentro do app (ver lib/app-mode.ts)
  const inApp = await blockPurchaseInApp();
  if (inApp) return inApp;
  const settings = await getSettings();
  if (!settings.billingEnabled)
    return { ok: false, message: "Durante o lançamento o Vitraa é gratuito — não há nada para pagar." };

  if (store.status === "SUSPENDED" || store.status === "REJECTED") return { ok: false, message: "Lojas suspensas não podem trocar de plano. Fale com o suporte." };
  const plan = typeof planId === "string" ? await db.plan.findFirst({ where: { id: planId, active: true } }) : null;
  if (!plan) return { ok: false, message: "Plano não encontrado." };

  let sub = await db.subscription.findUnique({ where: { storeId: store.id } });
  if (!sub) {
    // sem assinatura ainda: começa no plano grátis (nunca no pago antes de pagar)
    const free = await freePlanId(db, settings.defaultPlanId);
    sub = await db.subscription.upsert({
      where: { storeId: store.id },
      update: {},
      create: { storeId: store.id, planId: free ?? plan.id, status: "FREE" },
    });
  }

  // plano grátis: troca direto, sem cobrança
  if (plan.priceMonthly <= 0) {
    await db.subscription.update({
      where: { id: sub.id },
      data: { planId: plan.id, status: "FREE", currentPeriodEnd: null },
    });
    revalidatePath("/painel", "layout");
    return { ok: true, message: `Você agora está no plano ${plan.name}.` };
  }

  // reaproveita uma cobrança pendente do mesmo plano e valor, se houver
  const description = `Assinatura Vitraa — plano ${plan.name}, 30 dias (${plan.slug})`;
  const open = await db.transaction.findFirst({
    where: {
      storeId: store.id,
      type: "SUBSCRIPTION",
      status: "PENDING",
      amount: plan.priceMonthly,
      OR: [{ planId: plan.id }, { planId: null, description }],
    },
  });
  if (open) redirect(`/painel/pagamento/${open.id}`);

  const blocked = await paymentsUnavailable();
  if (blocked) return { ok: false, message: blocked };

  const tx = await db.transaction.create({
    data: {
      type: "SUBSCRIPTION",
      storeId: store.id,
      subscriptionId: sub.id,
      planId: plan.id,
      amount: plan.priceMonthly,
      status: "PENDING",
      method: "PIX",
      description,
    },
  });
  const charge = await getPaymentProvider().createCharge({
    amount: plan.priceMonthly,
    description: `Vitraa · Plano ${plan.name} · ${store.name}`,
    reference: tx.id,
  });
  await db.transaction.update({ where: { id: tx.id }, data: { externalId: charge.externalId } });
  redirect(`/painel/pagamento/${tx.id}`);
}
