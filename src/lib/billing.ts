import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { getSettings } from "./settings";
import { freePlanId } from "./payments";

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
  // dono desativado/banido tira a loja do ar; categoria desativada também
  const base: Prisma.StoreWhereInput = { status: "ACTIVE", deletedAt: null, owner: { active: true }, category: { active: true } };
  if (!settings.billingEnabled) return base;
  return {
    ...base,
    OR: [
      { subscription: { is: null } },
      { subscription: { status: { in: ["FREE", "ACTIVE"] } } },
      { subscription: { status: "TRIAL", currentPeriodEnd: { gte: new Date() } } },
      // teste num plano de preço zero: acabar o teste não pode tirar a loja do ar
      { subscription: { status: "TRIAL", plan: { priceMonthly: { lte: 0 } } } },
    ],
  };
}

export type StoreLimits = { maxProducts: number | null; maxCoupons: number | null; enforced: boolean };

export async function getStoreLimits(storeId: string): Promise<StoreLimits> {
  const settings = await getSettings();
  if (!settings.billingEnabled) return { maxProducts: null, maxCoupons: null, enforced: false };
  const sub = await db.subscription.findUnique({ where: { storeId }, include: { plan: true } });
  const now = new Date();
  // plano pago só vale enquanto o período pago (ou o teste) estiver correndo
  const paidRunning =
    sub &&
    (sub.plan.priceMonthly <= 0 ||
      // ativo sem data para vencer é cortesia do admin; teste sem data não vale
      (sub.status === "ACTIVE" && !sub.currentPeriodEnd) ||
      ((sub.status === "ACTIVE" || sub.status === "TRIAL") && sub.currentPeriodEnd && sub.currentPeriodEnd > now));
  if (sub && paidRunning) return { maxProducts: sub.plan.maxProducts, maxCoupons: sub.plan.maxCoupons, enforced: true };
  const freeId = await freePlanId(db, settings.defaultPlanId);
  const free = freeId ? await db.plan.findUnique({ where: { id: freeId } }) : null;
  return { maxProducts: free ? free.maxProducts : 15, maxCoupons: free ? free.maxCoupons : 1, enforced: true };
}

/** dias antes do vencimento em que a renovação aparece (mesma régua do aviso de fim do teste) */
const RENEW_DAYS = 7;

/**
 * Dá para pagar o plano pago em que a loja já está? Sim no teste, vencido, pendente ou perto do
 * fim (os dias que faltam não se perdem, ver settleTransaction). Em dia, ou cortesia sem data: não.
 */
export function canPayCurrentPlan(sub: { status: string; currentPeriodEnd: Date | null } | null, now = new Date()): boolean {
  if (sub?.status !== "ACTIVE") return true;
  return sub.currentPeriodEnd != null && sub.currentPeriodEnd.getTime() - now.getTime() <= RENEW_DAYS * 86_400_000;
}
