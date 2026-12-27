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

  it("a foto mostra só o número: o preço muda e o \"a partir de\" continua", async () => {
    await saveImportRows(storeId, [row("Corte", 3600, { priceType: "FIXED", section: "Cabelo" })], null, { bySection: true });
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Corte" } })).toMatchObject({ price: 3600, priceType: "FROM" });
  });

  it("a foto diz \"a partir de\": o produto de preço fixo passa a dizer também", async () => {
    await saveImportRows(storeId, [row("Escova", 5000, { section: "Cabelo" })], null);
    await saveImportRows(storeId, [row("Escova", 4500, { priceType: "FROM", section: "Cabelo" })], null, { bySection: true });
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Escova" } })).toMatchObject({ price: 4500, priceType: "FROM" });
  });

  it("importar de novo não apaga quantas pessoas o item serve", async () => {
    await saveImportRows(storeId, [row("Pizza grande", 5000)], null);
    await db.product.updateMany({ where: { storeId, name: "Pizza grande" }, data: { serves: 4 } });
    await saveImportRows(storeId, [row("Pizza grande", 5500, { description: "8 pedaços" })], null);
    await saveImportRows(storeId, [row("Pizza grande", 5600)], null, { bySection: true });
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Pizza grande" } })).toMatchObject({ price: 5600, description: "8 pedaços", serves: 4 });
  });

  it("item por kg, por quantidade ou com preço por sabor: muda só a descrição, nada do preço", async () => {
    const measure = { unit: "kg", min: 1000, step: 500, weigh: true };
    const group = (role: string) => [{ id: "g", name: "Grupo", role, min: 1, max: 1, choices: [{ id: "a", name: "A", price: 0 }, { id: "b", name: "B", price: 5500 }] }];
    const make = (name: string, data: object) => db.product.create({ data: { storeId, name, section: "Doces", description: "antes", price: 7500, promoPrice: 7000, ...data } });
    const before = [await make("Bolo kg", { measure }), await make("Brigadeiro cento", { options: group("pack") }), await make("Torta sabor", { options: group("flavor"), priceType: "FROM" })];
    for (const bySection of [false, true]) {
      const description = bySection ? "da foto" : "da planilha";
      const rows = before.map((p) => row(p.name, 350, { promoGiven: true, description, section: "Doces" }));
      expect(await saveImportRows(storeId, rows, null, { bySection })).toEqual({ created: 0, updated: 0, cut: 0, kept: 3 });
      for (const p of before) {
        const now = await db.product.findUniqueOrThrow({ where: { id: p.id } });
        expect(now).toEqual({ ...p, description, updatedAt: now.updatedAt });
      }
    }
  });

  it("foto: mesmo nome em outra seção vira outro produto, sem mexer no preço do primeiro", async () => {
    const foto = (over: Partial<ImportRow>) => row("Calabresa", 600, { priceType: "FIXED", section: "Esfihas", description: "Massa aberta", ...over });
    await saveImportRows(storeId, [row("Calabresa", 4500, { priceType: "FIXED", section: "Pizzas", description: "Com cebola" })], null, { bySection: true });
    expect(await saveImportRows(storeId, [foto({})], null, { bySection: true })).toEqual({ created: 1, updated: 0, cut: 0 });
    const achar = () => db.product.findMany({ where: { storeId, name: { startsWith: "Calabresa" } }, orderBy: { name: "asc" }, select: { name: true, price: true, section: true, description: true } });
    const pizza = { name: "Calabresa", price: 4500, section: "Pizzas", description: "Com cebola" };
    expect(await achar()).toEqual([pizza, { name: "Calabresa (Esfihas)", price: 600, section: "Esfihas", description: "Massa aberta" }]);
    // ler a mesma página de novo atualiza a esfiha, sem duplicar
    expect(await saveImportRows(storeId, [foto({ price: 700 })], null, { bySection: true })).toEqual({ created: 0, updated: 1, cut: 0 });
    expect(await achar()).toMatchObject([pizza, { name: "Calabresa (Esfihas)", price: 700 }]);
  });

  it("duas linhas que dão no mesmo produto novo: entra uma vez", async () => {
    await saveImportRows(storeId, [row("Frango", 4700, { section: "Pizzas" })], null);
    const linhas = [row("Frango", 600, { section: "Esfihas", priceType: "FIXED" }), row("Frango (Esfihas)", 650, { section: "Esfihas", priceType: "FIXED" })];
    expect(await saveImportRows(storeId, linhas, null, { bySection: true })).toEqual({ created: 1, updated: 0, cut: 0 });
    expect(await db.product.findMany({ where: { storeId, name: "Frango (Esfihas)" }, select: { price: true } })).toEqual([{ price: 600 }]);
  });

  it("foto: quem nunca separou por seção tem o produto atualizado, não duplicado", async () => {
    await saveImportRows(storeId, [row("Vitamina", 900, { section: "Destaques" })], null);
    expect(await saveImportRows(storeId, [row("Vitamina", 1100, { section: "Bebidas", priceType: "FIXED" })], null, { bySection: true })).toEqual({ created: 0, updated: 1, cut: 0 });
    expect(await db.product.findMany({ where: { storeId, name: { startsWith: "Vitamina" } }, select: { price: true, section: true } })).toEqual([{ price: 1100, section: "Destaques" }]);
  });

  it("planilha: vale só o nome, mesmo em outra seção (é o que a tela promete)", async () => {
    await saveImportRows(storeId, [row("Pudim", 900, { section: "Sobremesas" })], null);
    expect(await saveImportRows(storeId, [row("Pudim", 1000, { section: "Doces" })], null)).toEqual({ created: 0, updated: 1, cut: 0 });
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Pudim" } })).toMatchObject({ price: 1000, section: "Sobremesas" });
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
