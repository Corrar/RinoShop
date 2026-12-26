/** Banner pago com cupom: o código só aparece enquanto o cupom vale. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { getHeroSlides } from "@/lib/queries/public";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const TAG = `banner-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let couponId = "";
let promoId = "";

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" } });
  const owner = await db.user.create({ data: { name: TAG, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  ownerId = owner.id;
  const store = await db.store.create({ data: { ownerId, name: TAG, slug: TAG, categoryId: category.id, city: "Rinópolis", state: "SP", status: "ACTIVE" } });
  await db.product.create({ data: { storeId: store.id, name: "Lanche", price: 1000 } });
  const coupon = await db.coupon.create({ data: { storeId: store.id, code: "BANNER10", title: "10% off", description: "", discountType: "PERCENT", discountValue: 10, startsAt: new Date(Date.now() - 60_000), active: true } });
  couponId = coupon.id;
  const ad = await db.adProduct.findFirstOrThrow({ where: { type: "HOME_HERO" } });
  promoId = (await db.promotion.create({ data: { storeId: store.id, adProductId: ad.id, title: "Anúncio", couponId, startsAt: new Date(Date.now() - 30_000), endsAt: new Date(Date.now() + 86_400_000), days: 1, amount: 100, status: "ACTIVE" } })).id;
});
afterAll(async () => {
  await db.promotion.deleteMany({ where: { id: promoId } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { id: ownerId } });
});

const code = async () => (await getHeroSlides()).find((s) => s.id === promoId)?.couponCode;

it("cupom valendo aparece; pausado ou vencido some do banner e o anúncio continua", async () => {
  expect(await code()).toBe("BANNER10");
  await db.coupon.update({ where: { id: couponId }, data: { active: false } });
  expect(await code()).toBeNull();
  await db.coupon.update({ where: { id: couponId }, data: { active: true, endsAt: new Date(Date.now() - 1000) } });
  expect(await code()).toBeNull();
});
