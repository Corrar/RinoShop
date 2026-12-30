/** Painel › Produtos › lista pronta: grava só o que foi conferido, sem repetir e sem ligar nada escondido. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
let max: number | null = null;
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: max, maxCoupons: null }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));

import { addReadyItems } from "@/app/painel/produtos/ready-actions";
import type { ReadyInput } from "@/app/painel/produtos/ready-input";
import { chargeMode } from "@/lib/charge-mode";
import { readMonthly } from "@/lib/monthly";
import { readyMenus } from "@/lib/ready-items";

let storeId = "";
let otherId = "";
let ownerId = "";
const cats: Record<string, string> = {};

/** a loja de teste neste ramo, vazia */
async function as(category: string, data: { name?: string; offersServices?: boolean; serviceKind?: string | null } = {}) {
  await db.store.update({ where: { id: storeId }, data: { categoryId: cats[category], name: "Prontos Vitest", offersServices: false, serviceKind: null, ...data } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
}
const rows = () => db.product.findMany({ where: { storeId }, orderBy: { sortOrder: "asc" } });
const flags = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { offersServices: true, serviceKind: true } });
type Extra = { name: string; price: number };
const send = (menu: "services" | "items", items: { id: string; prices: (number | null)[] }[], { extra = [], turnOnServices }: { extra?: Extra[]; turnOnServices?: boolean } = {}) =>
  addReadyItems({ items: items.map((i) => ({ ...i, menu })), extra: extra.map((x) => ({ ...x, menu })), turnOnServices });

beforeAll(async () => {
  for (const c of await db.category.findMany({ where: { slug: { in: ["beleza", "pet", "acai-e-doces", "servicos"] } }, select: { id: true, slug: true } })) cats[c.slug] = c.id;
  ownerId = (await db.user.create({ data: { name: "Prontos Vitest", email: `prontos-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const make = async () => (await db.store.create({ data: { slug: `prontos-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: cats.beleza, name: "Prontos Vitest" } })).id;
  storeId = await make();
  otherId = await make();
});
beforeEach(async () => {
  max = null;
  await db.product.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId].filter(Boolean) } } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("addReadyItems", () => {
  it("barbearia: entra o preço conferido, com a duração, e só na própria loja", async () => {
    await as("beleza", { name: "Barbearia Vitest" });
    const r = await send("services", [{ id: "corte-masculino", prices: [4000] }, { id: "barba", prices: [2800] }], { extra: [{ name: "  Luzes  no cabelo ", price: 9000 }] });
    expect(r).toEqual({ ok: true, added: 3, message: "3 itens colocados na loja." });
    expect((await rows()).map((p) => [p.name, p.price, p.priceType, p.durationMin, p.section])).toEqual([
      ["Corte masculino", 4000, "FIXED", 30, "Cabelo"],
      ["Barba", 2800, "FIXED", 30, "Barba"],
      ["Luzes no cabelo", 9000, "FIXED", null, "Serviços"],
    ]);
    expect(await db.product.count({ where: { storeId: otherId } })).toBe(0);
    // Beleza já é categoria de serviço: a chave fica como estava, mesmo se a tela pedir
    await send("services", [{ id: "pezinho", prices: [1000] }], { turnOnServices: true });
    expect(await flags()).toEqual({ offersServices: false, serviceKind: null });
  });

  it("a loja que já tem “Cabelos” não ganha outra seção “Cabelo”", async () => {
    await as("beleza", { name: "Barbearia Vitest" });
    await db.product.create({ data: { storeId, name: "Luzes", price: 9000, section: "Cabelos" } });
    await send("services", [{ id: "corte-masculino", prices: [4000] }, { id: "barba", prices: [2800] }]);
    expect((await rows()).map((p) => p.section).sort()).toEqual(["Barba", "Cabelos", "Cabelos"]);
  });

  it("tocar duas vezes, ao mesmo tempo ou depois, não repete nem muda o que já está lá", async () => {
    await as("beleza", { name: "Barbearia Vitest" });
    const once = () => send("services", [{ id: "corte-masculino", prices: [4000] }, { id: "barba", prices: [2800] }], { extra: [{ name: "BARBA", price: 100 }] });
    const both = await Promise.all([once(), once()]);
    expect(both.map((r) => r.added).sort()).toEqual([0, 2]);
    expect(await send("services", [{ id: "barba", prices: [9900] }])).toMatchObject({ ok: true, added: 0, message: "Esses itens já estão na loja." });
    expect((await rows()).map((p) => [p.name, p.price])).toEqual([["Corte masculino", 4000], ["Barba", 2800]]);
  });

  it("chave desligada: só liga com a escolha da pessoa, e junta o ramo", async () => {
    await as("pet");
    expect((await send("services", [{ id: "banho", prices: [4500] }])).ok).toBe(true);
    expect(await flags()).toEqual({ offersServices: false, serviceKind: null });
    expect((await send("services", [{ id: "banho-e-tosa", prices: [7000] }], { turnOnServices: true })).ok).toBe(true);
    expect(await flags()).toEqual({ offersServices: true, serviceKind: "pet" });
    expect((await rows()).map((p) => [p.name, p.priceType])).toEqual([["Banho", "FROM"], ["Banho e tosa", "FROM"]]);
    // na lista de produtos a chave nunca muda
    await as("pet");
    await send("items", [{ id: "coleira", prices: [2000] }], { turnOnServices: true });
    expect((await flags()).offersServices).toBe(false);
  });

  it("falta de preço ou plano cheio: não entra nada, e a chave não liga", async () => {
    await as("pet");
    max = 2;
    const three = [{ id: "banho", prices: [4500] }, { id: "banho-e-tosa", prices: [7000] }, { id: "tosa-higienica", prices: [3000] }];
    expect(await send("services", three, { turnOnServices: true })).toEqual({ ok: false, message: "Cabem só mais 2 no seu plano. Desmarque 1 para continuar." });
    expect(await send("services", [three[0], { id: "banho-e-tosa", prices: [] }], { turnOnServices: true })).toEqual({ ok: false, message: "Falta o preço de um dos itens marcados." });
    for (const extra of [[{ name: "x", price: 100 }], [{ name: "Hidratação", price: 0 }], [{ name: "Hidratação", price: -5 }], [{ name: "Hidratação", price: 10.5 }], [{} as Extra]])
      expect((await send("services", [], { extra, turnOnServices: true })).ok, JSON.stringify(extra)).toBe(false);
    for (const bad of [null, {}, { items: [], extra: [] }, { items: [null] }, { extra: [null] }, { items: [{ menu: "x", id: "banho", prices: [1] }] }]) expect((await addReadyItems(bad as unknown as ReadyInput)).ok).toBe(false);
    expect(await rows()).toEqual([]);
    expect((await flags()).offersServices).toBe(false);
    max = 0;
    expect((await send("services", [three[0]])).message).toContain("Seu plano permite até 0 produtos");
  });

  it("doces: cento com sabores e bolo por kg ficam gravados com quantidade e medida", async () => {
    await as("acai-e-doces");
    await db.product.create({ data: { storeId, name: "Pudim", price: 1000, sortOrder: 7 } });
    expect((await send("items", [{ id: "brigadeiro", prices: [7500, 13_000, 9000, 15_500] }, { id: "bolo-por-kg", prices: [7500, 9000] }, { id: "mesa-de-festa", prices: [] }])).added).toBe(3);
    const [, sweet, cake, table] = await rows();
    expect(sweet).toMatchObject({ name: "Brigadeiro", price: 7500, measure: null, sortOrder: 8 });
    expect((sweet.options as { role: string }[]).map((g) => g.role)).toEqual(["pack", "flavor"]);
    expect(cake).toMatchObject({ price: 7500, measure: { unit: "kg", weigh: true }, stock: null });
    expect(table).toMatchObject({ price: 0, priceType: "QUOTE" });
    expect((table.questions as { label: string }[]).map((q) => q.label)).toEqual(["Qual é o tema?", "Quantas pessoas?", "Para que dia?"]);
    expect(cake.questions).toEqual([]);
  });

  it("foto e vídeo: a lista inteira entra, cada item com o jeito de cobrar dele", async () => {
    await as("servicos", { serviceKind: "photo" });
    const list = readyMenus({ categorySlug: "servicos", serviceKind: "photo" }).services!.rows;
    expect((await send("services", list.map((r) => ({ id: r.id, prices: r.slots.map((s) => s.example ?? 25_000) })))).added).toBe(9);
    const all = await rows();
    expect(all.map((p) => chargeMode(p))).toEqual(["qty", "from", "quote", "from", "from", "fixed", "qty", "measure", "quote"]);
    expect(all[0]).toMatchObject({ price: 20_000, durationMin: 60, measure: null });
    expect((all[0].options as { choices: { name: string; price: number }[] }[])[0].choices.map((c) => [c.name, c.price])).toEqual([["10 fotos", 0], ["20 fotos", 12_000], ["40 fotos", 30_000]]);
    expect(all[7]).toMatchObject({ price: 20_000, measure: { unit: "hora" } });
    const asks = (i: number) => (all[i].questions as { label: string }[]).map((q) => q.label);
    expect(asks(2)).toEqual(["Qual é a data do casamento?", "Quantas pessoas?", "Em qual cidade e local vai ser?"]);
    expect(asks(1)).toEqual(["Qual é a data da festa?", "Em qual cidade e local vai ser?"]);
    expect(asks(7)).toEqual(["Qual é a ocasião e a data?", "Em qual cidade e local vai ser?"]);
    expect(asks(5)).toEqual([]);
    // loja que está em outro ramo não alcança a lista de foto
    await as("servicos", { serviceKind: "install" });
    expect(await send("services", [{ id: "ensaio-gestante", prices: [100] }])).toMatchObject({ ok: false });
  });

  it("nutricionista: marcar tudo grava tempo, volta e descrição de cada serviço", async () => {
    await as("servicos", { name: "Nutricionista Vitest", serviceKind: "health" });
    const list = readyMenus({ ...me.store, categorySlug: "servicos" }).services!.rows;
    expect(list.map((r) => r.name)).toContain("Consulta nutricional");
    expect((await send("services", list.map((r) => ({ id: r.id, prices: r.slots.map((s) => s.example ?? 25_000) })))).added).toBe(list.length);
    const consult = (await rows()).find((p) => p.name === "Consulta nutricional")!;
    expect(consult).toMatchObject({ durationMin: 60, returnDays: 30 });
    expect(consult.description.length).toBeGreaterThan(10);
    // o por mês entra como duração, com o que a pessoa escreveu
    const month = (await rows()).find((p) => p.name === "Acompanhamento")!;
    expect(month).toMatchObject({ price: 25_000, priceType: "FIXED", monthly: { visits: null } });
    expect(readMonthly(month)!.prices).toEqual({ 1: 25_000, 3: 25_000 });
    expect((await rows()).filter((p) => p.monthly !== null)).toHaveLength(1);
  });
});
