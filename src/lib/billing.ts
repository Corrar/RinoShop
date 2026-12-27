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
  return limitsOf(sub, sub && paidRunning(sub) ? null : await freePlan(settings.defaultPlanId));
}

type Limits = { maxProducts: number | null; maxCoupons: number | null };
type SubWithPlan = Prisma.SubscriptionGetPayload<{ include: { plan: true } }>;

/** O plano da loja está valendo agora? Plano pago só enquanto o período pago (ou o teste) estiver correndo */
function paidRunning(sub: SubWithPlan, now = new Date()): boolean {
  return (
    sub.plan.priceMonthly <= 0 ||
    // ativo sem data para vencer é cortesia do admin; teste sem data não vale
    (sub.status === "ACTIVE" && !sub.currentPeriodEnd) ||
    ((sub.status === "ACTIVE" || sub.status === "TRIAL") && sub.currentPeriodEnd != null && sub.currentPeriodEnd > now)
  );
}

async function freePlan(defaultPlanId: string | null): Promise<Limits> {
  const freeId = await freePlanId(db, defaultPlanId);
  return (freeId ? await db.plan.findUnique({ where: { id: freeId }, select: { maxProducts: true, maxCoupons: true } }) : null) ?? { maxProducts: 15, maxCoupons: 1 };
}

/** `free` null = vale o plano da assinatura */
function limitsOf(sub: SubWithPlan | null, free: Limits | null): StoreLimits {
  const { maxProducts, maxCoupons } = free ?? sub!.plan;
  return { maxProducts, maxCoupons, enforced: true };
}

/**
 * Produtos além do limite do plano destas lojas: ficam guardados no painel, mas fora do cardápio público, da busca,
 * das vitrines e do pedido. Vale a ordem do cardápio. Vazio com a cobrança desligada.
 */
export async function productsOutsidePlan(storeIds: string[]): Promise<Set<string>> {
  const settings = await getSettings();
  const ids = [...new Set(storeIds)];
  if (!settings.billingEnabled || !ids.length) return new Set();
  const [subs, free] = await Promise.all([db.subscription.findMany({ where: { storeId: { in: ids } }, include: { plan: true } }), freePlan(settings.defaultPlanId)]);
  const byStore = new Map(subs.map((s) => [s.storeId, s]));
  const capped: { id: string; max: number }[] = [];
  for (const id of ids) {
    const sub = byStore.get(id) ?? null;
    const { maxProducts } = limitsOf(sub, sub && paidRunning(sub) ? null : free);
    if (maxProducts != null) capped.push({ id, max: maxProducts });
  }
  if (!capped.length) return new Set();
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT p."id" FROM (
      SELECT "id", "storeId", ROW_NUMBER() OVER (PARTITION BY "storeId" ORDER BY "sortOrder", "createdAt", "id") AS n
      FROM "Product" WHERE "storeId" = ANY(${capped.map((c) => c.id)})
    ) p
    JOIN UNNEST(${capped.map((c) => c.id)}::text[], ${capped.map((c) => c.max)}::int[]) AS l("storeId", max) ON l."storeId" = p."storeId"
    WHERE p.n > l.max`;
  return new Set(rows.map((r) => r.id));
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
