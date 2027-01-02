/** Painel do admin: contagem de erros por origem, buscas por dia no fuso de Rinópolis e quais lojas entram nas contas. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getErrorLog, getOverview, getPlansBoard, getSearchInsights, listUsers } from "@/lib/queries/admin";

const TAG = `insights-${randomUUID().slice(0, 8)}`;
const searches: string[] = [];

afterAll(async () => {
  await db.errorLog.deleteMany({ where: { fingerprint: { startsWith: TAG } } });
  await db.searchLog.deleteMany({ where: { id: { in: searches } } });
  // a assinatura sai junto com a loja
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.plan.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("página de Erros", () => {
  it("servidor e navegador somam todos os registros, não só as 100 linhas da lista", async () => {
    const before = await getErrorLog();
    const old = new Date("2001-01-01T00:00:00Z");
    await db.errorLog.createMany({
      data: [
        // erro de servidor antigo: fica fora das 100 linhas mais recentes
        { fingerprint: `${TAG}-srv`, source: "SERVER", message: TAG, count: 7, firstAt: old, lastAt: old },
        ...Array.from({ length: 100 }, (_, i) => ({ fingerprint: `${TAG}-c${i}`, source: "CLIENT", message: TAG, count: 1 })),
      ],
    });
    const after = await getErrorLog();
    expect(after.server - before.server).toBe(7);
    expect(after.browser - before.browser).toBe(100);
  });
});

describe("buscas por dia", () => {
  it("busca das 22h conta no dia de Rinópolis, não no dia seguinte (UTC)", async () => {
    const now = new Date("2031-05-12T12:00:00Z");
    const day = async () => (await getSearchInsights(5, now)).daily.find((d) => d.day === "2031-05-10")?.total ?? 0;
    const before = await day();
    // 22h de 10/05 em Rinópolis = 01h de 11/05 em UTC
    const s = await db.searchLog.create({ data: { query: "pizza", normalized: "pizza", resultsCount: 3, createdAt: new Date("2031-05-11T01:00:00Z") } });
    searches.push(s.id);
    expect((await day()) - before).toBe(1);
  });
});

describe("loja de teste, recusada e excluída", () => {
  it("ficam fora dos números do Caixa, de Planos e de Usuários", async () => {
    const [overview, plans] = [await getOverview("mes"), await getPlansBoard()];
    const { id: categoryId } = await db.category.findFirstOrThrow({ select: { id: true } });
    const owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: TAG, passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    const plan = await db.plan.create({ data: { slug: TAG, name: TAG, priceMonthly: 5000, sortOrder: 900 }, select: { id: true } });
    const shop = (name: string, over: { status?: "ACTIVE" | "REJECTED" | "DELETED"; isTest?: boolean; deletedAt?: Date }, sub?: string) =>
      db.store.create({
        data: {
          slug: `${TAG}-${name}`,
          name,
          ownerId: owner.id,
          categoryId,
          status: "ACTIVE",
          ...over,
          ...(sub && { subscription: { create: { planId: plan.id, status: sub } } }),
        },
      });
    await shop("valendo", {}, "FREE");
    await shop("teste", { isTest: true }, "FREE");
    await shop("teste-atrasada", { isTest: true }, "PAST_DUE");
    await shop("recusada", { status: "REJECTED" });
    await shop("excluida", { status: "DELETED", deletedAt: new Date() }, "FREE");

    const [overview2, plans2] = [await getOverview("mes"), await getPlansBoard()];
    // só a loja que está valendo muda as contas
    expect(overview2.health.stores.ACTIVE - overview.health.stores.ACTIVE).toBe(1);
    expect(overview2.health.newStores - overview.health.newStores).toBe(1);
    expect(plans2.activeStores - plans.activeStores).toBe(1);
    expect(plans2.freeActive - plans.freeActive).toBe(1);
    // assinatura paga de loja de teste não é receita
    await db.subscription.updateMany({ where: { store: { slug: `${TAG}-teste` } }, data: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 9e8) } });
    expect((await getPlansBoard()).totalMrr).toBe(plans.totalMrr);
    expect(plans2.wouldHide - plans.wouldHide).toBe(0);

    const card = plans2.plans.find((p) => p.id === plan.id)!;
    expect(card.subscribers).toBe(1);
    expect(card.byStatus).toEqual({ FREE: 1 });
    // apagar o plano continua travado enquanto qualquer loja apontar para ele
    expect(card.inUse).toBe(true);

    // 4 lojas ainda abertas no admin (a excluída não abre mais)
    expect((await listUsers({ q: TAG })).users[0]._count.stores).toBe(4);
  });
});
