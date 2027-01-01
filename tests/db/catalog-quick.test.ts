/** Preço e quantidade mudados na própria lista: dono certo, limites do cadastro, Desfazer e pedido no meio do caminho. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const alerted: string[][] = [];
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void alerted.push(ids) }));
const checked: string[] = [];
vi.mock("@/lib/item-check/server", () => ({ afterItemSaved: async (_s: unknown, id: string) => void checked.push(id) }));
const session = { userId: "" };
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => {
    const store = await db.store.findFirst({ where: { ownerId: session.userId }, include: { category: true } });
    if (!store) throw new Error("sem loja");
    return { user: { id: session.userId }, store };
  },
}));

const { changePrice, changeStock } = await import("@/app/painel/produtos/quick-actions");

const TAG = `nalista-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
let mine = "";
beforeAll(async () => {
  const cat = await db.category.upsert({ where: { slug: "lanches" }, update: {}, create: { slug: "lanches", name: "Lanches" }, select: { id: true } });
  for (const n of [1, 2]) {
    const u = await db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    users.push(u.id);
    const s = await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: u.id, categoryId: cat.id, name: "Lanche da Praça", status: "ACTIVE" }, select: { id: true } });
    if (n === 1) mine = s.id;
  }
});
beforeEach(() => {
  session.userId = users[0];
  alerted.length = checked.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

const add = async (over: Record<string, unknown> = {}) => (await db.product.create({ data: { storeId: mine, name: "Pastel", price: 1000, ...over } as never, select: { id: true } })).id;
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id }, select: { price: true, stock: true, available: true } });

describe("preço na lista", () => {
  it("grava em centavos, devolve o de antes e o Desfazer volta", async () => {
    const id = await add();
    expect(await changePrice(id, "12,50", 1000)).toEqual({ ok: true, was: 1000, now: 1250 });
    expect((await row(id)).price).toBe(1250);
    expect(checked).toEqual([id]);
    expect(await changePrice(id, "10,00", 1250)).toMatchObject({ ok: true, now: 1000 });
    expect((await row(id)).price).toBe(1000);
  });
  it("outra loja não mexe no preço nem na quantidade", async () => {
    const id = await add({ stock: 5 });
    session.userId = users[1];
    expect(await changePrice(id, "1,00", 1000)).toMatchObject({ ok: false });
    expect(await changeStock(id, 1, 5)).toMatchObject({ ok: false });
    expect(await row(id)).toEqual({ price: 1000, stock: 5, available: true });
  });
  it("recusa o que o cadastro recusa: vazio, letra, negativo, acima do máximo e mínimo zerado", async () => {
    const id = await add();
    for (const typed of ["", "dez", "-1", "1.000.000,01", "1,2,3"]) expect(await changePrice(id, typed, 1000), typed).toMatchObject({ ok: false, message: expect.any(String) });
    expect(await changePrice(id, "1.000.000,00", 1000)).toMatchObject({ ok: true, now: 100_000_000 });
    const from = await add({ priceType: "FROM" });
    expect(await changePrice(from, "0", 1000)).toMatchObject({ ok: false });
    expect(await changePrice(from, "15", 1000)).toMatchObject({ ok: true, now: 1500 });
    // nem o que não é texto, vindo de fora da tela
    for (const bad of [null, 5, { a: 1 }, ["1"]]) expect(await changePrice(id, bad as never, 1000)).toMatchObject({ ok: false });
    expect(await changePrice({ contains: "" } as never, "1,00", 1000)).toMatchObject({ ok: false });
  });
  it("mudou em outro aparelho: nada é gravado", async () => {
    const id = await add({ price: 1100 });
    expect(await changePrice(id, "12,00", 1000)).toMatchObject({ ok: false, message: expect.stringContaining("mudou") });
    expect((await row(id)).price).toBe(1100);
  });
  it("promoção, orçamento, kg e tamanho com preço só mudam no cadastro", async () => {
    for (const over of [{ promoPrice: 800 }, { priceType: "QUOTE" }, { measure: { unit: "kg", min: 1000, step: 500, weigh: true } }, { options: [{ id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "g", name: "Grande", price: 500 }] }] }]) {
      const id = await add(over);
      expect(await changePrice(id, "12,00", 1000), JSON.stringify(over)).toMatchObject({ ok: false, message: expect.stringContaining("cadastro") });
      expect((await row(id)).price).toBe(1000);
    }
  });
});

describe("quantidade na lista", () => {
  it("zerar tira de venda; repor volta e avisa quem espera", async () => {
    const id = await add({ stock: 5 });
    expect(await changeStock(id, 0, 5)).toEqual({ ok: true, was: 5, now: 0, wasOn: true });
    expect(await row(id)).toMatchObject({ stock: 0, available: false });
    expect(alerted).toEqual([]);
    expect(await changeStock(id, 8, 0)).toMatchObject({ ok: true, now: 8, wasOn: false });
    expect(await row(id)).toMatchObject({ stock: 8, available: true });
    expect(alerted).toEqual([[id]]);
  });
  it("o que a loja pausou com unidade continua pausado, também no Desfazer de um zero", async () => {
    const id = await add({ stock: 5, available: false });
    await changeStock(id, 9, 5);
    expect(await row(id)).toMatchObject({ stock: 9, available: false });
    const r = await changeStock(id, 0, 9);
    expect(r.ok && (await changeStock(id, 9, 0, r.wasOn))).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ stock: 9, available: false });
    expect(alerted).toEqual([]);
  });
  it("um pedido baixou no meio do caminho: nada é gravado, e a pessoa confere", async () => {
    const id = await add({ stock: 4 });
    expect(await changeStock(id, 10, 5)).toMatchObject({ ok: false, message: expect.stringContaining("mudou") });
    expect((await row(id)).stock).toBe(4);
  });
  it("os mesmos limites do cadastro, e só em quem controla estoque", async () => {
    const id = await add({ stock: 5 });
    for (const n of [-1, 1.5, 100_000, Number.NaN, null, {}]) expect(await changeStock(id, n as never, 5), String(n)).toMatchObject({ ok: false });
    expect(await changeStock(id, 99_999, 5)).toMatchObject({ ok: true });
    for (const over of [{ stock: null }, { stock: 5, leadTimeDays: 2 }]) expect(await changeStock(await add(over), 3, 5)).toMatchObject({ ok: false });
  });
});
