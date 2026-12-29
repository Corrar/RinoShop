/** Quantas vezes a revisão da loja e o aviso do Início vão ao banco, contadas no próprio Prisma. */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
let sql: string[] = [];
db.$on("query", (e) => void (/^SELECT 1$|^(BEGIN|COMMIT)/.test(e.query) || sql.push(e.query)));
// lib/db.ts usa o cliente que já existe
(globalThis as { prisma?: unknown }).prisma = db;
const { loadStoreReview, onRequestReady } = await import("@/lib/store-review/server");

const TAG = `revisao-${randomUUID().slice(0, 8)}`;
let ownerId = "", storeId = "";
beforeAll(async () => {
  const [main, extra] = await Promise.all(["lanches", "padarias"].map((slug) => db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } })));
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: main.id, extraCategoryId: extra.id, name: "Loja da Conta", catalogOnRequest: true, sellsVehicles: true } })).id;
  await db.product.createMany({ data: Array.from({ length: 80 }, (_, i) => ({ storeId, name: `Lanche ${i + 1}`, price: 2000, section: "Lanches" })) });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
  delete (globalThis as { prisma?: unknown }).prisma;
});

/** o Prisma avisa a consulta um instante depois de responder */
const count = async <T,>(run: () => Promise<T>): Promise<[T, number]> => {
  sql = [];
  const out = await run();
  await new Promise((r) => setTimeout(r, 100));
  return [out, sql.length];
};

describe("idas ao banco", () => {
  it("no pior caso (segunda categoria, garagem, 80 itens), 5 na revisão e 2 no Início", async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } });
    await count(async () => null);
    const [review, n] = await count(() => loadStoreReview(store));
    expect(review.findings.map((f) => f.id)).toContain("sob-consulta");
    expect(n).toBe(5);
    expect(await count(() => onRequestReady(store))).toEqual([80, 2]);
    expect(await count(() => onRequestReady({ ...store, catalogOnRequest: false }))).toEqual([0, 0]);
  });
});
