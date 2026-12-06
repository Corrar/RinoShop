"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { getSettings } from "@/lib/settings";

/** Inicia a assinatura de um plano pago: cria a cobrança PIX e leva para o pagamento. */
export async function subscribeToPlan(planId: string) {
  const { store } = await requireMerchant();
  const settings = await getSettings();
  if (!settings.billingEnabled)
    return { ok: false, message: "Durante o lançamento o RinoShop é gratuito — não há nada para pagar." };

  const plan = await db.plan.findFirst({ where: { id: planId, active: true } });
  if (!plan) return { ok: false, message: "Plano não encontrado." };

  let sub = await db.subscription.findUnique({ where: { storeId: store.id } });
  if (!sub) {
    sub = await db.subscription.create({
      data: { storeId: store.id, planId: settings.defaultPlanId ?? plan.id, status: "FREE" },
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

  // reaproveita uma cobrança pendente igual, se houver
  const description = `Assinatura RinoShop — plano ${plan.name}, 30 dias (${plan.slug})`;
  const open = await db.transaction.findFirst({
    where: { storeId: store.id, type: "SUBSCRIPTION", status: "PENDING", description, amount: plan.priceMonthly },
  });
  if (open) redirect(`/painel/pagamento/${open.id}`);

  const tx = await db.transaction.create({
    data: {
      type: "SUBSCRIPTION",
      storeId: store.id,
      subscriptionId: sub.id,
      amount: plan.priceMonthly,
      status: "PENDING",
      method: "PIX",
      description,
    },
  });
  const charge = await getPaymentProvider().createCharge({
    amount: plan.priceMonthly,
    description: `RinoShop · Plano ${plan.name} · ${store.name}`,
    reference: tx.id,
  });
  await db.transaction.update({ where: { id: tx.id }, data: { externalId: charge.externalId } });
  redirect(`/painel/pagamento/${tx.id}`);
}
