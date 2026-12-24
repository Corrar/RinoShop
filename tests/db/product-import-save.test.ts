/**
 * Gravação compartilhada da importação (planilha e foto) contra o banco: cria, atualiza
 * pelo nome sem duplicar, respeita o limite do plano e grava "a partir de".
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { ImportRow } from "@/lib/product-import";
import { saveImportRows } from "@/lib/product-import-save";

let storeId = "";
let ownerId = "";

const row = (name: string, price: number, over: Partial<ImportRow> = {}): ImportRow => ({
  line: 1,
  name,
  price,
  promoPrice: null,
  promoGiven: false,
  description: "",
  section: "Lanches",
  ...over,
});

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const owner = await db.user.create({
    data: { name: "Import Vitest", email: `import-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" },
  });
  ownerId = owner.id;
  const store = await db.store.create({
    data: { slug: `import-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Import Vitest" },
  });
  storeId = store.id;
});

afterAll(async () => {
  if (storeId) await db.store.delete({ where: { id: storeId } }).catch(() => {});
  if (ownerId) await db.user.delete({ where: { id: ownerId } }).catch(() => {});
});

describe("saveImportRows", () => {
  it("cria com o tipo de preço e atualiza pelo nome sem duplicar", async () => {
    const r1 = await saveImportRows(storeId, [row("X-Burger", 1890), row("Corte", 3000, { priceType: "FROM", section: "Cabelo" })], null);
    expect(r1).toEqual({ created: 2, updated: 0, cut: 0 });
    const corte = await db.product.findFirstOrThrow({ where: { storeId, name: "Corte" } });
    expect(corte).toMatchObject({ price: 3000, priceType: "FROM", section: "Cabelo" });

    const r2 = await saveImportRows(storeId, [row("X-Salada", 2000), row("córte", 3500)], null);
    expect(r2).toEqual({ created: 1, updated: 1, cut: 0 });
    const corte2 = await db.product.findFirstOrThrow({ where: { id: corte.id } });
    expect(corte2).toMatchObject({ price: 3500, priceType: "FROM" });
    expect(await db.product.count({ where: { storeId, name: { equals: "Corte", mode: "insensitive" } } })).toBe(1);
  });

  it("atualização com tipo de preço troca o tipo", async () => {
    await saveImportRows(storeId, [row("Corte", 3600, { priceType: "FIXED" })], null);
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Corte" } })).toMatchObject({ price: 3600, priceType: "FIXED" });
  });

  it("preço novo num item sob orçamento vira preço fixo e aparece na loja", async () => {
    await saveImportRows(storeId, [row("Instalação", 100)], null);
    const p = await db.product.findFirstOrThrow({ where: { storeId, name: "Instalação" } });
    await db.product.update({ where: { id: p.id }, data: { priceType: "QUOTE" } });
    await saveImportRows(storeId, [row("Instalação", 5000, { promoPrice: 4000, promoGiven: true })], null);
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ price: 5000, promoPrice: 4000, priceType: "FIXED" });
  });

  it("promoção atual sai quando deixa de ser menor que o preço novo", async () => {
    const p = await db.product.findFirstOrThrow({ where: { storeId, name: "X-Burger" } });
    await db.product.update({ where: { id: p.id }, data: { promoPrice: 900, price: 1000 } });
    await saveImportRows(storeId, [row("X-Burger", 800)], null);
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ price: 800, promoPrice: null });
  });

  it("corta o que passa do limite do plano", async () => {
    const before = await db.product.count({ where: { storeId } });
    const max = before + 1;
    const r = await saveImportRows(storeId, [row("Novo 1", 100), row("Novo 2", 100), row("Novo 3", 100), row("Novo 4", 100)], max);
    expect(r).toEqual({ created: 1, updated: 0, cut: 3 });
    expect(await db.product.count({ where: { storeId } })).toBe(max);
  });
});
