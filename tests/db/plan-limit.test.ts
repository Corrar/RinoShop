/** Limite do plano com a cobrança ligada: vale igual na página, na busca, na sacola e no pedido, e não dá para passar com dois envios juntos. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";

const plan = vi.hoisted(() => ({ on: true, id: "" }));
vi.mock("@/lib/settings", async (orig) => ({
  ...(await orig<typeof import("@/lib/settings")>()),
  getSettings: async () => ({ billingEnabled: plan.on, defaultPlanId: plan.id }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: () => undefined }));
let storeId = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ store: await db.store.findUniqueOrThrow({ where: { id: storeId } }) }) }));

const { productsOutsidePlan } = await import("@/lib/billing");
const { getCartPreview } = await import("@/lib/cart-preview");
const { priceOrder } = await import("@/lib/orders");
const { getStorePage } = await import("@/lib/queries/public");
const { getStoreMenu } = await import("@/lib/queries/store-page");
const { getDailyDeals } = await import("@/lib/queries/product-tiles");
const { saveCoupon, toggleCouponActive } = await import("@/app/painel/cupons/actions");

const TAG = `plano-${randomUUID().slice(0, 8)}`;
let ownerId = "";
const ids: string[] = [];

beforeAll(async () => {
  plan.id = (await db.plan.create({ data: { slug: TAG, name: TAG, priceMonthly: 0, maxProducts: 2, maxCoupons: 1 } as never, select: { id: true } })).id;
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Loja do plano", city: "Rinópolis", state: "SP", status: "ACTIVE", pickupAvailable: true }, select: { id: true } })).id;
  for (let i = 0; i < 3; i++) ids.push((await db.product.create({ data: { storeId, name: `Item ${i}`, price: 1000, promoPrice: 10, sortOrder: i }, select: { id: true } })).id);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.plan.deleteMany({ where: { id: plan.id } });
  await db.$disconnect();
});

const price = (id: string) => priceOrder({ storeId, lines: [{ productId: id, qty: 1, note: "" }], mode: "PICKUP", coupon: null });

describe("produto além do limite", () => {
  it("fica fora da página, da sacola, das ofertas e do pedido", async () => {
    expect([...(await productsOutsidePlan([storeId]))]).toEqual([ids[2]]);
    expect((await getStoreMenu(storeId)).map((p) => p.id)).toEqual(ids.slice(0, 2));
    expect((await getStorePage(TAG))!.products.map((p) => p.id)).toEqual(ids.slice(0, 2));
    expect((await getCartPreview(storeId, ids.map((productId) => ({ productId, qty: 1, options: [] }))))!.count).toBe(2);
    expect((await getDailyDeals(500)).map((d) => d.id)).not.toContain(ids[2]);
    expect((await price(ids[1])).total).toBe(10);
    await expect(price(ids[2])).rejects.toThrow(/Nenhum item|saiu do/);
  });

  it("plano pago vencido vale como o gratuito; em dia, vale o dele; sem cobrança, não há limite", async () => {
    const paid = await db.plan.create({ data: { slug: `${TAG}-pago`, name: TAG, priceMonthly: 5000, maxProducts: null, maxCoupons: null } as never, select: { id: true } });
    try {
      const end = (ms: number) => ({ planId: paid.id, status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + ms) });
      await db.subscription.create({ data: { storeId, ...end(86_400_000) } });
      expect((await productsOutsidePlan([storeId])).size).toBe(0);
      await db.subscription.update({ where: { storeId }, data: end(-86_400_000) });
      expect((await productsOutsidePlan([storeId])).size).toBe(1);
      plan.on = false;
      expect((await productsOutsidePlan([storeId])).size).toBe(0);
    } finally {
      plan.on = true;
      await db.subscription.deleteMany({ where: { storeId } });
      await db.plan.delete({ where: { id: paid.id } });
    }
  });
});

describe("cupons ligados ao mesmo tempo", () => {
  const live = () => db.coupon.count({ where: { storeId, active: true } });
  it("criar vários juntos liga só o que o plano permite", async () => {
    const save = (i: number) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ code: `JUNTO${i}`, title: "Cinco", description: "", discountType: "PERCENT", discountValue: "5", minOrder: "", startsAt: localDayKey(new Date()), endsAt: "", maxUses: "", active: "on" })) fd.set(k, v);
      return saveCoupon({ ok: false } as never, fd);
    };
    await Promise.all([0, 1, 2, 3, 4].map(save));
    expect(await db.coupon.count({ where: { storeId } })).toBe(5);
    expect(await live()).toBe(1);
  });
  it("ligar vários juntos também", async () => {
    await db.coupon.updateMany({ where: { storeId }, data: { active: false } });
    const rows = await db.coupon.findMany({ where: { storeId }, select: { id: true } });
    const res = await Promise.all(rows.map((c) => toggleCouponActive(c.id, true)));
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    expect(await live()).toBe(1);
  });
});
