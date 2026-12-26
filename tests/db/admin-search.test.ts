/** Buscas do admin (Lojas, Usuários e Financeiro): acham sem acento, e o número de cada aba é o que ela abre. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { exportTransactions, listStores, listTransactions, listUsers } from "@/lib/queries/admin";

const TAG = randomUUID().slice(0, 8);
let shop: string;
let paused: string;
let owner: string;
let categoryId: string;

beforeAll(async () => {
  categoryId = (await db.category.create({ data: { slug: `admsearch-${TAG}`, name: `Busca ${TAG}`, sortOrder: 900 }, select: { id: true } })).id;
  owner = (await db.user.create({ data: { email: `admsearch-${TAG}@teste.vitraa`, name: `Conceição ${TAG}`, passwordHash: "x", role: "MERCHANT" } })).id;
  await db.user.create({ data: { email: `admsearch-cliente-${TAG}@teste.vitraa`, name: `Conceicao ${TAG}`, passwordHash: "x", role: "CUSTOMER", active: false } });
  const store = (n: number, name: string, status: "ACTIVE" | "SUSPENDED") =>
    db.store.create({ data: { slug: `admsearch-${TAG}-${n}`, ownerId: owner, categoryId, name: `${name} ${TAG}`, status }, select: { id: true } });
  shop = (await store(1, "Mercadinho Bom Preço", "ACTIVE")).id;
  paused = (await store(2, "Otica Visao", "SUSPENDED")).id;
  await db.transaction.create({ data: { storeId: shop, type: "OTHER", amount: 1000, status: "PAID", method: "PIX", description: `Mensalidade ${TAG}` } });
  await db.transaction.create({ data: { type: "OTHER", amount: 2000, status: "PENDING", method: "PIX", description: `Divulgação ${TAG}` } });
});

afterAll(async () => {
  await db.transaction.deleteMany({ where: { description: { contains: TAG } } });
  await db.store.deleteMany({ where: { slug: { startsWith: `admsearch-${TAG}` } } });
  await db.user.deleteMany({ where: { email: { contains: TAG } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.$disconnect();
});

const storeIds = async (q: string) => (await listStores({ q: `${q} ${TAG}` })).stores.map((s) => s.id).sort();
const userNames = async (q: string) => (await listUsers({ q: `${q} ${TAG}` })).users.map((u) => u.name).sort();
const paid = async (loja: string) => (await listTransactions({ periodo: "tudo", loja: `${loja} ${TAG}` })).totals.amount;

describe("busca sem acento", () => {
  it("lojas: pelo nome, com ou sem acento dos dois lados", async () => {
    for (const q of ["bom preco", "Bom Preço", "BOM PRECO"]) expect(await storeIds(q), q).toEqual([shop]);
    for (const q of ["ótica visão", "otica visao"]) expect(await storeIds(q), q).toEqual([paused]);
  });

  it("lojas: pelo nome e pelo e-mail do dono", async () => {
    expect(await storeIds("conceicao")).toEqual([shop, paused].sort());
    expect((await listStores({ q: `ADMSEARCH-${TAG}@teste` })).stores).toHaveLength(2);
  });

  it("usuários", async () => {
    for (const q of ["conceicao", "Conceição"]) expect(await userNames(q), q).toEqual([`Conceicao ${TAG}`, `Conceição ${TAG}`]);
  });

  it("financeiro: pela loja e pela descrição, na lista e no CSV", async () => {
    for (const q of ["bom preco", "bom preço"]) expect(await paid(q), q).toBe(1000);
    for (const q of ["divulgacao", "Divulgação"]) expect(await paid(q), q).toBe(2000);
    expect(await exportTransactions({ periodo: "tudo", loja: `bom preco ${TAG}` })).toHaveLength(1);
  });

  it("texto que não existe não acha nada", async () => {
    expect(await storeIds("zzzz")).toEqual([]);
    expect(await userNames("zzzz")).toEqual([]);
    expect(await paid("zzzz")).toBe(0);
  });
});

describe("número de cada aba", () => {
  it("lojas: conta com a busca e os filtros, menos o da própria aba", async () => {
    expect((await listStores({ q: TAG, status: "ACTIVE" })).statusCounts).toEqual({ ACTIVE: 1, SUSPENDED: 1 });
    expect((await listStores({ q: `bom preco ${TAG}`, status: "SUSPENDED" })).statusCounts).toEqual({ ACTIVE: 1 });
    expect((await listStores({ q: `zzzz ${TAG}` })).statusCounts).toEqual({});
  });

  it("usuários: conta com a busca e a situação, menos o papel", async () => {
    expect((await listUsers({ q: TAG, papel: "MERCHANT" })).roles).toEqual({ MERCHANT: 1, CUSTOMER: 1 });
    expect((await listUsers({ q: TAG, papel: "MERCHANT", status: "ativo" })).roles).toEqual({ MERCHANT: 1 });
    expect((await listUsers({ q: `zzzz ${TAG}` })).roles).toEqual({});
  });
});
