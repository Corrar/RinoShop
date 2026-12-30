/** Revisão da loja de roupa no banco: peça sem quantidade por tamanho, vendidas antigas e o conferente calado. */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
let sql = 0;
db.$on("query", (e) => void (/^SELECT 1$|^(BEGIN|COMMIT)/.test(e.query) || sql++));
(globalThis as { prisma?: unknown }).prisma = db;
const { loadStoreReview } = await import("@/lib/store-review/server");
const { loadItemChecks, itemProblemCounts } = await import("@/lib/item-check/server");
const { axisGroup, presetSizes } = await import("@/lib/variants");

const TAG = `revisao-roupa-${randomUUID().slice(0, 8)}`;
const SIZE = axisGroup("size", presetSizes[0].sizes.slice(1, 4));
/** peça de antes do Modo Roupas: o grupo não tem o eixo */
const OLD = { id: "g1", name: "Tamanho", min: 1, max: 1, choices: [{ id: "a", name: "P", price: 0 }, { id: "b", name: "M", price: 0 }] };
const ONE = axisGroup("size", [{ id: "tam_unico", name: "Único" }]);
let ownerId = "", storeId = "";
const cats: Record<string, string> = {};
const store = () => db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } });
const ids = async () => (await loadStoreReview(await store())).findings.map((f) => f.id);
const add = (name: string, data: object = {}) => db.product.create({ data: { storeId, name, price: 8000, section: "Vestidos", imageUrl: "/f.jpg", ...data } });
const grid = (productId: string, qty: number) => db.productVariant.createMany({ data: SIZE.choices.map((c) => ({ productId, sizeId: c.id, colorId: "", qty })) });

beforeAll(async () => {
  for (const slug of ["moda", "presentes"]) cats[slug] = (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug } })).id;
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({
    data: { slug: TAG, ownerId, categoryId: cats.moda, name: "Boutique da Praça", status: "ACTIVE", whatsapp: "18999990000", logoUrl: "/l.jpg", coverUrl: "/c.jpg", description: "Roupas femininas, do P ao GG.", openingHours: JSON.stringify({ "1": [["08:00", "18:00"]] }), pickupAvailable: true },
  })).id;
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.store.update({ where: { id: storeId }, data: { categoryId: cats.moda } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
  delete (globalThis as { prisma?: unknown }).prisma;
});

describe("peça com tamanho e sem quantidade", () => {
  it("avisa uma vez só, por peça antiga ou nova, e some com as quantidades", async () => {
    const a = await add("Vestido azul", { options: [SIZE] });
    const b = await add("Vestido verde", { options: [OLD] });
    await add("Bolsa");
    await add("Lenço", { options: [ONE], stock: 2 });
    await add("Vestido sob encomenda", { options: [SIZE], leadTimeDays: 5 });
    await add("Vestido vendido", { options: [SIZE], available: false });
    const r = await loadStoreReview(await store());
    expect(r.findings).toEqual([expect.objectContaining({ id: "sem-quantidade", title: "2 peças com tamanho e sem quantidade" })]);
    await grid(a.id, 1);
    expect((await loadStoreReview(await store())).findings).toEqual([expect.objectContaining({ title: "1 peça com tamanho e sem quantidade", href: `/painel/produtos/${b.id}` })]);
  });
  it("outro ramo com opção de tamanho não recebe o aviso", async () => {
    await add("Camiseta", { options: [OLD] });
    await db.store.update({ where: { id: storeId }, data: { categoryId: cats.presentes } });
    expect(await ids()).not.toContain("sem-quantidade");
  });
  it("não custa mais idas ao banco", async () => {
    await add("Vestido azul", { options: [SIZE] });
    const s = await store();
    await new Promise((r) => setTimeout(r, 100));
    sql = 0;
    await loadStoreReview(s);
    await new Promise((r) => setTimeout(r, 100));
    expect(sql).toBeLessThanOrEqual(5);
  });
});

describe("vendidas e conferente", () => {
  it("muitas vendidas há mais de 30 dias: sugere apagar", async () => {
    await add("Bolsa");
    await db.product.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ storeId, name: `Blusa ${i}`, price: 4000, imageUrl: "/f.jpg", section: "Blusas", stock: 0, available: false })) });
    expect(await ids()).toEqual([]);
    await db.$executeRaw`UPDATE "Product" SET "updatedAt" = now() - interval '40 days' WHERE "storeId" = ${storeId} AND "available" = false`;
    expect(await ids()).toEqual(["vendidas"]);
  });
  it("o conferente não conta nem manda para a IA a peça com tamanho", async () => {
    const text = "Modelos sortidos: lisa, listrada ou floral";
    const p = await add("Blusa", { options: [SIZE], description: text });
    await grid(p.id, 1);
    expect(await loadItemChecks(await store())).toEqual({ items: [], pending: 0 });
    expect((await itemProblemCounts([storeId])).size).toBe(0);
    await add("Blusa lisa", { description: text });
    expect((await loadItemChecks(await store())).items.map((i) => i.name)).toEqual(["Blusa lisa"]);
  });
});
