/** Salvar a peça com quantidade por tamanho: grava a grade, respeita o pedido que chegou no meio e o combo. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
const told: string[][] = [];
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void told.push(ids) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

import { saveProduct } from "@/app/painel/produtos/actions";
import { chargeWire, emptyCharge, type ChargeForm } from "@/components/painel/charge/form";
import { comboEligible } from "@/lib/combo";
import { openedMark } from "@/lib/opened-mark";
import { variantAxes, type Variant } from "@/lib/variants";
import { loadVariants, sellAtCounter, setVariants } from "@/lib/variants-server";

const TAG = `roupasalvar-${randomUUID().slice(0, 8)}`;
const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const SIZE = { id: "eixo_tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ["p", "m"].map(choice) };
const v = (s: string, q: number, c = ""): Variant => ({ s, c, q });
let ownerId = "";
let storeId = "";
let id = "";

function form(fields: Record<string, string>, product = id) {
  const fd = new FormData();
  const base = { id: product, name: "Vestido", description: "", price: "99,00", promoPrice: "", imageUrl: "", section: "Vestidos", tags: "", options: "[]", axes: JSON.stringify([SIZE]), available: "on", availableBefore: "1", variants: "", variantsBefore: "[]" };
  for (const [k, x] of Object.entries({ ...base, ...fields })) if (x !== "SEM") fd.set(k, x);
  return fd;
}
async function save(fields: Record<string, string>, product = id) {
  try {
    const r = await saveProduct(null, form(fields, product));
    if (!r) throw new Error("a ação devolveu nada");
    return r;
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const, message: "" };
    throw e;
  }
}
const row = (x = id) => db.product.findUniqueOrThrow({ where: { id: x } });
const grid = async (x = id) => Object.fromEntries(((await loadVariants([x])).get(x) ?? []).map((g) => [g.s + (g.c && `/${g.c}`), g.q]));
const J = JSON.stringify;

beforeAll(async () => {
  const cat = await db.category.upsert({ where: { slug: "moda" }, update: {}, create: { slug: "moda", name: "Moda" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Teste", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cat.id, name: "Boutique da Praça", offersServices: false } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  id = (await db.product.create({ data: { storeId, name: "Vestido", price: 9900, section: "Vestidos", options: [SIZE] } })).id;
  await db.$transaction((tx) => setVariants(tx, id, [v("p", 2), v("m", 1)]));
  told.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
});
const BEFORE = J([v("p", 2), v("m", 1)]);

describe("salvar a peça", () => {
  it("peça nova nasce com a grade e a soma", async () => {
    expect(await save({ variants: J([v("p", 1), v("m", 3)]) }, "")).toMatchObject({ ok: true });
    const p = await db.product.findFirstOrThrow({ where: { storeId, id: { not: id } } });
    expect(p).toMatchObject({ stock: 4, available: true });
    expect(await grid(p.id)).toEqual({ p: 1, m: 3 });
    expect(variantAxes(p.options).size?.choices.map((c) => c.id)).toEqual(["p", "m"]);
  });
  it("peça nova com tudo zerado fica fora de venda; sem dizer quantas tem, vende como antes", async () => {
    await save({ name: "Zerada", variants: J([v("p", 0), v("m", 0)]) }, "");
    await save({ name: "Sem conta", variants: "" }, "");
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Zerada" } })).toMatchObject({ stock: 0, available: false });
    const free = await db.product.findFirstOrThrow({ where: { storeId, name: "Sem conta" } });
    expect(free).toMatchObject({ stock: null, available: true });
    expect(await grid(free.id)).toEqual({});
  });
  it("vendeu com a tela aberta: o que a loja não mudou não volta; o que ela mudou fica", async () => {
    await sellAtCounter({ id: storeId, slug: TAG }, id, { s: "p", c: "" });
    await save({ price: "89,00", variants: J([v("p", 2), v("m", 6)]), variantsBefore: BEFORE });
    expect(await grid()).toEqual({ p: 1, m: 6 });
    expect(await row()).toMatchObject({ stock: 7, price: 8900 });
  });
  it("a última saiu num pedido: mudar só o preço não põe de volta à venda", async () => {
    await sellAtCounter({ id: storeId, slug: TAG }, id, { s: "p", c: "" }, 2);
    await sellAtCounter({ id: storeId, slug: TAG }, id, { s: "m", c: "" });
    await save({ price: "89,00", variants: BEFORE, variantsBefore: BEFORE });
    expect(await row()).toMatchObject({ stock: 0, available: false, price: 8900 });
  });
  it("repor pelo cadastro volta à venda e avisa quem esperava", async () => {
    await db.$transaction((tx) => setVariants(tx, id, [v("p", 0), v("m", 0)]));
    await save({ variants: J([v("p", 1), v("m", 0)]), variantsBefore: J([v("p", 0), v("m", 0)]), availableBefore: "0" });
    expect(await row()).toMatchObject({ stock: 1, available: true });
    expect(told).toEqual([[id]]);
  });
  it("fora de venda por escolha da loja continua fora", async () => {
    await db.product.update({ where: { id }, data: { available: false } });
    await save({ variants: J([v("p", 5), v("m", 1)]), variantsBefore: BEFORE, available: "SEM", availableBefore: "0" });
    expect(await row()).toMatchObject({ stock: 6, available: false });
  });
  it("mudar o nome do tamanho mantém a quantidade; tirar um tamanho leva a dele", async () => {
    const axes = J([{ ...SIZE, choices: [{ ...choice("p"), name: "Pequeno" }] }]);
    await save({ axes, variants: J([v("p", 2)]), variantsBefore: BEFORE });
    expect(await grid()).toEqual({ p: 2 });
    expect(variantAxes((await row()).options).size?.choices[0].name).toBe("Pequeno");
  });
  it("sem nenhum tamanho a peça volta a ter uma quantidade só", async () => {
    await save({ axes: "[]", variants: "", variantsBefore: BEFORE, stock: "4", stockBefore: "3" });
    expect(await grid()).toEqual({});
    expect((await row()).stock).toBe(4);
  });
  it("aba antiga, sem os campos da grade, não mexe na quantidade", async () => {
    await save({ options: J([SIZE]), axes: "SEM", variants: "SEM", variantsBefore: "SEM", stock: "50", stockBefore: "9" });
    expect(await grid()).toEqual({ p: 2, m: 1 });
    expect((await row()).stock).toBe(3);
  });
  it("tamanho com preço próprio continua contando", async () => {
    const f: ChargeForm = { ...emptyCharge("fashion", "fixed"), title: "Tamanho", flavorId: "eixo_tam", flavorAxis: "size", fixed: { price: "", on: true, rows: [{ id: "p", name: "P", price: "99,00" }, { id: "m", name: "M", price: "109,00" }] } };
    await save({ axes: "[]", charge: J(chargeWire(f, "fashion")), variants: J([v("p", 2), v("m", 4)]), variantsBefore: BEFORE });
    expect(await grid()).toEqual({ p: 2, m: 4 });
    expect(await row()).toMatchObject({ price: 9900, stock: 6 });
  });
  it("tamanho mudado em outro aparelho: não salva por cima", async () => {
    const opened = openedMark("product", (await row()) as never);
    await db.product.update({ where: { id }, data: { options: [{ ...SIZE, choices: ["p", "m", "g"].map(choice) }] } });
    const r = await save({ opened, variants: BEFORE, variantsBefore: BEFORE, axes: J([{ ...SIZE, choices: [choice("p")] }]) });
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/outro aparelho/) });
    expect(await grid()).toEqual({ p: 2, m: 1 });
  });
  it("lixo na grade: o que não existe na peça é ignorado e número fora do limite é cortado", async () => {
    await save({ variants: J([v("p", 99999), v("inventado", 7), { s: "m", c: "", q: "abc" }]), variantsBefore: "não é json" });
    expect(await grid()).toEqual({ p: 999, m: 0 });
  });
});

describe("o que não combina com quantidade por tamanho", () => {
  it("sob encomenda deixa de contar e mantém os tamanhos", async () => {
    await save({ leadTimeDays: "5", variants: "", variantsBefore: BEFORE });
    expect(await grid()).toEqual({});
    const p = await row();
    expect(p).toMatchObject({ stock: null, leadTimeDays: 5, available: true });
    expect(variantAxes(p.options).size?.choices).toHaveLength(2);
  });
  it("não vira combo, não entra em combo, e quem está num combo não passa a contar", async () => {
    const [a, b] = await Promise.all(["Cinto", "Lenço"].map((name) => db.product.create({ data: { storeId, name, price: 1000 } })));
    const combo = (items: string[]) => ({ comboShown: "1", comboOn: "on", comboItems: J(items.map((productId) => ({ productId, qty: 1 }))) });
    expect(await save({ ...combo([a.id, b.id]), variants: BEFORE, variantsBefore: BEFORE })).toMatchObject({ ok: false, message: expect.stringMatching(/combo/) });
    // aba antiga também não
    expect(await save({ ...combo([a.id, b.id]), axes: "SEM", variants: "SEM", options: J([SIZE]) })).toMatchObject({ ok: false });
    expect(await save({ ...combo([a.id, id]), name: "Kit", axes: "[]" }, "")).toMatchObject({ ok: false, message: expect.stringMatching(/Vestido/) });
    expect(await grid()).toEqual({ p: 2, m: 1 });
    await db.product.create({ data: { storeId, name: "Kit", price: 1000, comboItems: [{ productId: a.id, qty: 1 }, { productId: b.id, qty: 1 }] } });
    expect(await save({ name: "Cinto", variants: J([v("p", 1), v("m", 1)]) }, a.id)).toMatchObject({ ok: false, message: expect.stringMatching(/combo/) });
    expect(await grid(a.id)).toEqual({});
  });
  it("peça antiga que está num combo: abrir e salvar não tira o combo de venda", async () => {
    const old = await db.product.create({ data: { storeId, name: "Camiseta", price: 1000, options: [{ ...SIZE, axis: undefined }] as never } });
    await db.product.create({ data: { storeId, name: "Kit", price: 1500, comboItems: [{ productId: old.id, qty: 2 }] } });
    expect(await save({ name: "Camiseta" }, old.id)).toMatchObject({ ok: true });
    const p = await row(old.id);
    expect(comboEligible(p)).toBe(true);
    expect((p.options as { choices: unknown[] }[])[0].choices).toHaveLength(2);
  });
  it("loja que não é de moda não cria quantidade por tamanho", async () => {
    const mine = me;
    me = { store: { ...me.store, category: { slug: "mercados" }, offersServices: false } };
    try {
      const other = await db.product.create({ data: { storeId, name: "Arroz", price: 1000 } });
      await save({ name: "Arroz", variants: J([v("p", 1), v("m", 1)]) }, other.id);
      expect(await grid(other.id)).toEqual({});
    } finally {
      me = mine;
    }
  });
});
