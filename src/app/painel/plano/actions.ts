"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { freePlanId, getPaymentProvider, paymentsUnavailable } from "@/lib/payments";
import { getSettings } from "@/lib/settings";
import { isAndroidApp } from "@/lib/app-mode-server";
import { planChangeRefusal } from "@/lib/plan-rules";

/** Inicia a assinatura de um plano pago: cria a cobrança PIX e leva para o pagamento. */
export async function subscribeToPlan(planId: string) {
  const { store } = await requireMerchant();
  const settings = await getSettings();
  const plan = typeof planId === "string" ? await db.plan.findFirst({ where: { id: planId, active: true } }) : null;
  if (!plan) return { ok: false, message: "Plano não encontrado." };
  // app da Play Store: sem compra de plano pago dentro do app (voltar ao grátis pode);
  // loja em análise não paga plano (ver lib/plan-rules.ts)
  const refusal = planChangeRefusal({
    inApp: await isAndroidApp(),
    billingEnabled: settings.billingEnabled,
    storeStatus: store.status,
    priceMonthly: plan.priceMonthly,
  });
  if (refusal) return { ok: false, message: refusal };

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

  // cortesia sem data para vencer: não há o que pagar
  if (sub.planId === plan.id && sub.status === "ACTIVE" && !sub.currentPeriodEnd)
    return { ok: false, message: "Seu plano já está ativo e sem data para vencer. Não há nada para pagar." };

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
