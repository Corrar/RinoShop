/** Prévia da impressora: o pedido de exemplo cobra por item, então produto por kg ou sob orçamento não serve. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/lib/db";
import { sampleProducts } from "@/lib/printer/sample";

const TAG = `previa-${randomUUID().slice(0, 8)}`;
let owner = "", storeId = "";
beforeAll(async () => {
  owner = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Prévia Vitest", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner, categoryId, name: "Prévia Vitest", status: "ACTIVE" }, select: { id: true } })).id;
  await db.product.createMany({
    data: [
      { storeId, name: "Bolo por quilo", price: 7500, sortOrder: 1, measure: { unit: "kg", min: 1000, step: 500, weigh: true } },
      { storeId, name: "Festa completa", price: 5000, sortOrder: 2, priceType: "QUOTE" },
      { storeId, name: "Vela", price: 800, sortOrder: 3 },
      { storeId, name: "Kit", price: 3000, sortOrder: 4, priceType: "FROM" },
    ],
  });
});
afterAll(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: owner } });
});

it("só entram itens com preço por unidade", async () => {
  expect((await sampleProducts(storeId)).map((p) => p.name)).toEqual(["Vela", "Kit"]);
});
