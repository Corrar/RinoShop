/** Estado do menu do painel: o que está no ar agora, só desta loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/lib/db";
import { menuUse } from "@/lib/queries/panel-menu";

const TAG = `menu-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
let ownerId = "", a = "", b = "";
beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: "mercados" }, select: { id: true } });
  const make = async (n: number) => (await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId, categoryId, name: "Loja Exemplo", status: "ACTIVE" } })).id;
  [a, b] = [await make(1), await make(2)];
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});
const use = (id: string, over = {}) => menuUse({ id, loyaltyEnabled: false, referralEnabled: false, ...over }, "America/Sao_Paulo");

it("loja nova: tudo zerado", async () => {
  expect(await use(a)).toEqual({ coupons: 0, liveCoupons: 0, cards: false, deals: 0, ads: 0, pendingAds: 0, unanswered: 0, works: false, couriers: false, loyalty: false, referral: false });
});
it("conta o que está no ar; vencido, desligado, de uma pessoa ou de outra loja não entra", async () => {
  const now = Date.now();
  const coupon = (code: string, over = {}) => db.coupon.create({ data: { storeId: a, code, title: "x", discountValue: 10, ...over } });
  await Promise.all([coupon("A"), coupon("B", { endsAt: new Date(now + DAY) }), coupon("C", { endsAt: new Date(now - DAY) }), coupon("D", { active: false }), coupon("E", { userId: ownerId }), coupon("F", { storeId: b })]);
  await db.portfolioItem.create({ data: { storeId: a, title: "Trabalho", images: [] } });
  const ad = await db.adProduct.findFirstOrThrow({ select: { id: true } });
  const promo = (status: string, ends: number) => db.promotion.create({ data: { storeId: a, adProductId: ad.id, title: "x", startsAt: new Date(now - 5 * DAY), endsAt: new Date(now + ends * DAY), days: 3, amount: 100, status } });
  await Promise.all([promo("ACTIVE", 1), promo("ACTIVE", -1), promo("PENDING_PAYMENT", 1), promo("PENDING_REVIEW", 1), promo("REJECTED", 1)]);
  const review = (comment: string, over = {}) => db.review.create({ data: { storeId: a, rating: 5, comment, userId: ownerId, ...over } });
  await Promise.all([review("Muito bom"), review(""), review("Oi", { reply: "Obrigada" }), review("x", { hiddenAt: new Date() })]);
  expect(await use(a, { loyaltyEnabled: true })).toMatchObject({ coupons: 2, ads: 2, pendingAds: 1, unanswered: 1, works: true, loyalty: true });
  // à espera do dia, esgotado e entrega grátis em loja que não cobra entrega: a loja ainda tem, mas ninguém usa agora
  await Promise.all([coupon("G", { startsAt: new Date(now + DAY) }), coupon("H", { maxUses: 2, uses: 2 }), coupon("I", { discountType: "FREE_DELIVERY" })]);
  expect(await use(a)).toMatchObject({ coupons: 5, liveCoupons: 2 });
  await db.store.update({ where: { id: a }, data: { deliveryAvailable: true, deliveryFee: 500 } });
  expect(await use(a)).toMatchObject({ coupons: 5, liveCoupons: 3, cards: false });
  await db.storeClient.create({ data: { id: randomUUID(), storeId: a, light: true, name: "x", data: "x" } });
  expect((await use(a)).cards).toBe(true);
  expect(await use(b)).toMatchObject({ coupons: 1, works: false, unanswered: 0 });
});
