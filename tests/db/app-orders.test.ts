/** Cartão fidelidade e avaliação de quem comprou só fazem sentido em loja que recebe pedido pelo app. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/lib/db";
import { storeTakesAppOrders } from "@/lib/queries/app-orders";
import { getKitCard } from "@/lib/queries/kit-card";

const TAG = `sem-pedido-${randomUUID().slice(0, 8)}`;
let storeId = "";

beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } });
  const owner = await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: cat.id, name: TAG, city: "Bauru", state: "SP" }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: `${TAG}@teste.local` } });
  await db.$disconnect();
});

it("sem produto e só com remédio de receita não recebe; com um produto comum, mesmo esgotado, recebe", async () => {
  expect(await storeTakesAppOrders(storeId)).toBe(false);
  await db.product.create({ data: { storeId, name: "Antibiótico", price: 1000, requiresPrescription: true } });
  expect(await storeTakesAppOrders(storeId)).toBe(false);
  await db.product.create({ data: { storeId, name: "Vitamina", price: 1000, available: false } });
  expect(await storeTakesAppOrders(storeId)).toBe(true);
});

it("cartaz do cartão fidelidade: só sai quando dá para juntar selo pelo app", async () => {
  await db.product.deleteMany({ where: { storeId } });
  const store = await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyRewardType: "PERCENT" } });
  expect(await getKitCard(store)).toBeNull();
  await db.product.create({ data: { storeId, name: "Vitamina", price: 1000 } });
  expect(await getKitCard(store)).toMatchObject({ prize: expect.stringContaining("desconto") });
});

it("cartaz do cartão fidelidade: some enquanto o produto do prêmio está esgotado", async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.product.create({ data: { storeId, name: "Vitamina", price: 1000 } });
  const prize = await db.product.create({ data: { storeId, name: "Cinto", price: 1500 }, select: { id: true } });
  const store = await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: prize.id } });
  expect(await getKitCard(store)).toMatchObject({ prize: "1 Cinto" });
  for (const off of [{ available: false }, { available: true, stock: 0 }]) {
    await db.product.update({ where: { id: prize.id }, data: off });
    expect(await getKitCard(store)).toBeNull();
  }
  await db.product.update({ where: { id: prize.id }, data: { stock: 3 } });
  expect(await getKitCard(store)).toMatchObject({ prize: "1 Cinto" });
});
