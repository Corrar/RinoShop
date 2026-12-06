import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { getSettings } from "./settings";

/**
 * Regras de monetização por assinatura.
 *
 * - settings.billingEnabled = false (lançamento): toda loja ATIVA aparece e não há
 *   limites de produtos/cupons.
 * - settings.billingEnabled = true: a loja precisa de assinatura FREE (plano de
 *   preço 0), TRIAL dentro do prazo ou ACTIVE. Lojas PAST_DUE/CANCELLED somem do
 *   app público e os limites do plano passam a valer.
 */
export async function visibleStoreWhere(): Promise<Prisma.StoreWhereInput> {
  const settings = await getSettings();
  const base: Prisma.StoreWhereInput = { status: "ACTIVE" };
  if (!settings.billingEnabled) return base;
  return {
    ...base,
    OR: [
      { subscription: { is: null } },
      { subscription: { status: { in: ["FREE", "ACTIVE"] } } },
      { subscription: { status: "TRIAL", currentPeriodEnd: { gte: new Date() } } },
    ],
  };
}

export type StoreLimits = { maxProducts: number | null; maxCoupons: number | null; enforced: boolean };

export async function getStoreLimits(storeId: string): Promise<StoreLimits> {
  const settings = await getSettings();
  if (!settings.billingEnabled) return { maxProducts: null, maxCoupons: null, enforced: false };
  const sub = await db.subscription.findUnique({ where: { storeId }, include: { plan: true } });
  if (!sub) return { maxProducts: 15, maxCoupons: 1, enforced: true };
  return { maxProducts: sub.plan.maxProducts, maxCoupons: sub.plan.maxCoupons, enforced: true };
}
