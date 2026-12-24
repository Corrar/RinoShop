/** Assinatura paga: renovar durante o teste não perde nem dobra dias, o estorno devolve ao que era e a cortesia sem data vale. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("@/lib/settings", async (orig) => ({
  ...(await orig<typeof import("@/lib/settings")>()),
  getSettings: async () => ({ billingEnabled: true, defaultPlanId: null }),
}));
const { canPayCurrentPlan, getStoreLimits } = await import("@/lib/billing");
const { refundTransactionEffects, settleTransaction } = await import("@/lib/payments");

const TAG = `pag-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
let ownerId = "";
let storeId = "";
let planId = "";
let otherPlanId = "";

const setSub = (status: string, end: Date | null, plan = planId) =>
  db.subscription.upsert({
    where: { storeId },
    update: { status, currentPeriodEnd: end, planId: plan },
    create: { storeId, planId: plan, status, currentPeriodEnd: end },
  });
const sub = () => db.subscription.findUniqueOrThrow({ where: { storeId } });
const charge = async (plan = planId) =>
  (
    await db.transaction.create({
      data: { type: "SUBSCRIPTION", storeId, subscriptionId: (await sub()).id, planId: plan, amount: 4990, description: "Assinatura Vitraa — plano Teste, 30 dias (teste)" },
      select: { id: true },
    })
  ).id;
const pay = async (plan = planId) => {
  const id = await charge(plan);
  await settleTransaction(id);
  return id;
};

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Loja Paga" }, select: { id: true } })).id;
  const plan = (n: string) =>
    db.plan.create({ data: { slug: `${TAG}-${n}`, name: n, priceMonthly: 4990, maxProducts: 321, maxCoupons: 32, active: false }, select: { id: true } });
  planId = (await plan("pro")).id;
  otherPlanId = (await plan("outro")).id;
});

beforeEach(async () => {
  await db.transaction.deleteMany({ where: { storeId } });
});

afterAll(async () => {
  await db.transaction.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.plan.deleteMany({ where: { id: { in: [planId, otherPlanId] } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("pagar o plano", () => {
  it("no meio do teste do mesmo plano: os 30 dias começam quando o teste acaba", async () => {
    const trialEnd = new Date(Date.now() + 10 * DAY);
    await setSub("TRIAL", trialEnd);
    const id = await charge();
    await settleTransaction(id);
    expect(await sub()).toMatchObject({ status: "ACTIVE", currentPeriodEnd: new Date(trialEnd.getTime() + 30 * DAY) });
    // confirmar duas vezes não dobra
    expect((await settleTransaction(id)).status).toBe("ALREADY_PAID");
    expect((await sub()).currentPeriodEnd).toEqual(new Date(trialEnd.getTime() + 30 * DAY));
  });

  it("teste vencido, ou teste de outro plano: 30 dias a partir de agora", async () => {
    for (const [end, plan] of [
      [new Date(Date.now() - DAY), planId],
      [new Date(Date.now() + 10 * DAY), otherPlanId],
    ] as const) {
      await setSub("TRIAL", end, plan);
      const before = Date.now();
      await pay();
      const s = await sub();
      expect(s).toMatchObject({ status: "ACTIVE", planId });
      expect(s.currentPeriodEnd!.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY);
      expect(s.currentPeriodEnd!.getTime()).toBeLessThan(before + 30 * DAY + 60_000);
    }
  });

  it("cortesia sem data para acabar: pagar não põe prazo nela, e estornar não tira", async () => {
    await setSub("ACTIVE", null);
    const id = await pay();
    expect(await sub()).toMatchObject({ status: "ACTIVE", currentPeriodEnd: null });
    await refundTransactionEffects(id);
    expect(await sub()).toMatchObject({ status: "ACTIVE", planId, currentPeriodEnd: null });
  });
});

describe("estorno", () => {
  it("de quem pagou no meio do teste: volta ao teste, com a mesma data", async () => {
    const trialEnd = new Date(Date.now() + 10 * DAY);
    await setSub("TRIAL", trialEnd);
    await refundTransactionEffects(await pay());
    expect(await sub()).toMatchObject({ status: "TRIAL", planId, currentPeriodEnd: trialEnd });
  });

  it("com outra mensalidade ainda paga: segue ativo até devolver a última", async () => {
    const trialEnd = new Date(Date.now() + 10 * DAY);
    await setSub("TRIAL", trialEnd);
    const [a, b] = [await pay(), await pay()];
    expect((await sub()).currentPeriodEnd).toEqual(new Date(trialEnd.getTime() + 60 * DAY));
    await refundTransactionEffects(a);
    expect(await sub()).toMatchObject({ status: "ACTIVE", currentPeriodEnd: new Date(trialEnd.getTime() + 30 * DAY) });
    await refundTransactionEffects(b);
    expect(await sub()).toMatchObject({ status: "TRIAL", currentPeriodEnd: trialEnd });
  });

  it("cortesia com data, renovada e estornada: continua ativa até a data", async () => {
    const end = new Date(Date.now() + 10 * DAY);
    await setSub("ACTIVE", end);
    await refundTransactionEffects(await pay());
    expect(await sub()).toMatchObject({ status: "ACTIVE", currentPeriodEnd: end });
  });

  it("sem dias sobrando: volta ao plano grátis", async () => {
    await setSub("FREE", null);
    await refundTransactionEffects(await pay());
    expect(await sub()).toMatchObject({ status: "FREE", currentPeriodEnd: null });
  });
});

describe("limites do plano", () => {
  it("ativo sem data para vencer (cortesia) vale; teste sem data ou período vencido, não", async () => {
    await setSub("ACTIVE", null);
    expect(await getStoreLimits(storeId)).toMatchObject({ maxProducts: 321, maxCoupons: 32 });
    await setSub("TRIAL", null);
    expect((await getStoreLimits(storeId)).maxProducts).not.toBe(321);
    await setSub("ACTIVE", new Date(Date.now() - DAY));
    expect((await getStoreLimits(storeId)).maxProducts).not.toBe(321);
  });
});

describe("botão de pagar no plano atual", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  const inDays = (n: number) => new Date(now.getTime() + n * DAY);
  it("aparece no teste, vencido, pendente ou perto do fim; some com o plano em dia", () => {
    expect(canPayCurrentPlan({ status: "TRIAL", currentPeriodEnd: inDays(20) }, now)).toBe(true);
    expect(canPayCurrentPlan({ status: "TRIAL", currentPeriodEnd: inDays(-1) }, now)).toBe(true);
    expect(canPayCurrentPlan({ status: "PAST_DUE", currentPeriodEnd: null }, now)).toBe(true);
    expect(canPayCurrentPlan({ status: "ACTIVE", currentPeriodEnd: inDays(-3) }, now)).toBe(true);
    expect(canPayCurrentPlan({ status: "ACTIVE", currentPeriodEnd: inDays(5) }, now)).toBe(true);
    expect(canPayCurrentPlan({ status: "ACTIVE", currentPeriodEnd: inDays(20) }, now)).toBe(false);
    // cortesia sem data: não há o que pagar
    expect(canPayCurrentPlan({ status: "ACTIVE", currentPeriodEnd: null }, now)).toBe(false);
    expect(canPayCurrentPlan(null, now)).toBe(true);
  });
});
