/** Assistente do lojista: "Colocar na loja" grava só o que foi conferido, sem repetir e sem ligar nada escondido. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
let max: number | null = null;
const paths: unknown[][] = [];
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: max, maxCoupons: null }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: (...a: unknown[]) => void paths.push(a) }));

import { addGuideItems, turnOnGuideService } from "@/app/painel/assistente/actions";
import { chargeMode } from "@/lib/charge-mode";
import { loadItemChecks } from "@/lib/item-check/server";
import type { ItemAsk, ItemFix } from "@/lib/item-check/types";
import { readMonthly } from "@/lib/monthly";
import { guideStoreOf } from "@/lib/store-guide/store";
import type { GuidePick, GuideSave } from "@/lib/store-guide/types";

let storeId = "";
let otherId = "";
let ownerId = "";
const cats: Record<string, string> = {};

/** a loja de teste neste ramo */
async function as(category: string, data: { offersServices?: boolean; serviceKind?: string | null } = {}) {
  await db.store.update({ where: { id: storeId }, data: { categoryId: cats[category], offersServices: false, serviceKind: null, ...data } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
}
const rows = () => db.product.findMany({ where: { storeId }, orderBy: { sortOrder: "asc" } });
const flags = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { offersServices: true, serviceKind: true } });
const askPrice: ItemAsk = { key: "price", label: "Qual é o preço?", kind: "money", required: true };
const pick = (name: string, fix: ItemFix, over: Partial<GuidePick> = {}): GuidePick => ({ name, description: "", section: "", fix, asks: [], answers: {}, minutes: null, leadDays: null, ...over });
const priced = (name: string, price: string, over: Partial<GuidePick> = {}) => pick(name, { mode: "fixed" }, { asks: [askPrice], answers: { price }, ...over });
const send = (picks: GuidePick[], asService: GuideSave["asService"] = null) => addGuideItems({ picks, asService });
const choices = (options: unknown) => (options as { name: string; role?: string; max: number; choices: { name: string; price: number }[] }[]).map((g) => [g.role ?? g.name, g.choices.map((c) => [c.name, c.price])]);

beforeAll(async () => {
  for (const c of await db.category.findMany({ where: { slug: { in: ["beleza", "acai-e-doces", "presentes", "casa-e-construcao", "farmacias", "saude"] } }, select: { id: true, slug: true } })) cats[c.slug] = c.id;
  ownerId = (await db.user.create({ data: { name: "Assistente Vitest", email: `assistente-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const make = async () => (await db.store.create({ data: { slug: `assistente-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: cats.beleza, name: "Assistente Vitest" } })).id;
  storeId = await make();
  otherId = await make();
});
beforeEach(async () => {
  max = null;
  paths.length = 0;
  await db.product.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId].filter(Boolean) } } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("addGuideItems", () => {
  it("grava cada jeito de cobrar, no fim do cardápio e só na própria loja", async () => {
    await as("acai-e-doces");
    await db.product.create({ data: { storeId, name: "Pudim", price: 1000, section: "Bolos", sortOrder: 7 } });
    await db.product.create({ data: { storeId: otherId, name: "Fatia de bolo", price: 900 } });
    const r = await send([
      priced("  Fatia   de bolo ", "12,50", { description: "Sai na sexta", section: "bolos" }),
      pick("Brigadeiro", { mode: "qty", packs: [{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100 }] }, {
        asks: [{ key: "pack:50", label: "Meio cento", kind: "money", required: false }, { key: "pack:100", label: "Cento", kind: "money", required: true }],
        answers: { "pack:50": "75", "pack:100": "130,00" },
      }),
      pick("Bolo simples", { mode: "measure", unit: "kg", price: 6000 }, { leadDays: 2 }),
      pick("Bolo decorado", { mode: "from", price: 9000 }),
      pick("Mesa de festa", { mode: "quote" }, { section: "Festas" }),
      pick("Bolo de pote", { mode: "fixed", price: 1500, flavors: { title: "Sabor", items: [], max: 2 } }, { asks: [{ key: "flavors", label: "Quais sabores?", kind: "names", required: true }], answers: { flavors: "Ninho, Morango e Ninho" } }),
    ]);
    expect(r).toEqual({ ok: true, added: 6, skipped: [] });
    const [, slice, sweet, kg, from, table, jar] = await rows();
    // a seção escrita de outro jeito entra na que a loja já tem
    expect(slice).toMatchObject({ name: "Fatia de bolo", description: "Sai na sexta", price: 1250, priceType: "FIXED", section: "Bolos", sortOrder: 8, available: true, imageUrl: null });
    expect(chargeMode(sweet)).toBe("qty");
    expect(sweet).toMatchObject({ price: 7500, section: "Cardápio" });
    expect(choices(sweet.options)).toEqual([["pack", [["Meio cento", 0], ["Cento", 5500]]]]);
    expect(kg).toMatchObject({ price: 6000, measure: { unit: "kg" }, stock: null, leadTimeDays: 2, durationMin: null });
    expect(from).toMatchObject({ price: 9000, priceType: "FROM", measure: null });
    expect(table).toMatchObject({ price: 0, priceType: "QUOTE", section: "Festas", leadTimeDays: null });
    expect((table.questions as unknown[]).length).toBeGreaterThan(0);
    expect(choices(jar.options)).toEqual([["Sabor", [["Ninho", 0], ["Morango", 0]]]]);
    expect((await rows()).map((p) => p.sortOrder)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(await db.product.findMany({ where: { storeId: otherId }, select: { name: true, price: true } })).toEqual([{ name: "Fatia de bolo", price: 900 }]);
    const { slug } = me.store as { slug: string };
    expect(paths.map((p) => p[0])).toEqual(expect.arrayContaining(["/painel/produtos", "/painel/produtos/adicionais", "/painel", `/loja/${slug}`]));
    expect(await flags()).toEqual({ offersServices: false, serviceKind: null });
  });

  it("combo em que o cliente monta cada um: grava a montagem, e o conferente fica quieto", async () => {
    await as("acai-e-doces");
    const flavors = { title: "Complemento", items: [{ name: "Granola" }, { name: "Banana" }], max: 2 };
    const r = await send([pick("Combo 2 açaís", { mode: "fixed", price: 3000, build: { units: 2, name: "Açaí" }, flavors }), pick("Açaí 500 ml", { mode: "fixed", price: 1800, flavors })]);
    expect(r).toMatchObject({ ok: true, added: 2 });
    const [combo, cup] = await rows();
    expect(combo).toMatchObject({ price: 3000, build: { units: 2, name: "Açaí" } });
    expect(choices(combo.options)).toEqual([["Complemento", [["Granola", 0], ["Banana", 0]]]]);
    expect(cup.build).toBeNull();
    const { store } = me as unknown as { store: Parameters<typeof loadItemChecks>[0] };
    expect(await loadItemChecks(store)).toMatchObject({ items: [], pending: 0 });
  });

  it("o conferente não pede para conferir de novo o que a loja acabou de montar", async () => {
    await as("acai-e-doces");
    vi.stubEnv("ANTHROPIC_API_KEY", "teste");
    vi.stubEnv("ITEM_CHECK_AI", "1");
    try {
      // brigadeiro a preço fixo é o tipo de item que deixa dúvida
      await send([priced("Brigadeiro", "60"), priced("Torta de limão", "70")]);
      const store = { ...me.store, status: "ACTIVE" } as never;
      expect(await loadItemChecks(store)).toMatchObject({ items: [], pending: 0 });
      // sem a marca da gravação, ele ficaria esperando a conferência
      await db.itemCheck.deleteMany({ where: { product: { storeId } } });
      expect(await loadItemChecks(store)).toMatchObject({ pending: 1 });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("nome repetido fica de fora e volta na lista; tocar duas vezes não repete", async () => {
    await as("acai-e-doces");
    await db.product.create({ data: { storeId, name: "Pão de Mel", price: 700 } });
    const once = () => send([priced("PAO DE MEL", "9"), priced("Cocada", "5"), priced("cocada", "6")]);
    const both = await Promise.all([once(), once()]);
    expect(both.map((r) => r.ok && r.added).sort()).toEqual([0, 1]);
    expect(both.find((r) => r.ok && r.added === 1)).toEqual({ ok: true, added: 1, skipped: ["PAO DE MEL", "cocada"] });
    expect(both.find((r) => r.ok && r.added === 0)).toMatchObject({ skipped: ["PAO DE MEL", "Cocada", "cocada"] });
    expect((await rows()).map((p) => [p.name, p.price])).toEqual([["Pão de Mel", 700], ["Cocada", 500]]);
  });

  it("plano cheio: não entra nada, o serviço não liga e a mensagem diz quantos cabem", async () => {
    await as("casa-e-construcao");
    max = 2;
    await db.product.create({ data: { storeId, name: "Tinta", price: 9000 } });
    expect(await send([priced("Pintura", "100"), priced("Massa corrida", "50")], "install")).toEqual({ ok: false, message: "Cabe só mais 1 no seu plano. Desmarque 1 para continuar." });
    max = 1;
    expect(await send([priced("Pintura", "100")], "install")).toMatchObject({ ok: false, message: expect.stringContaining("Seu plano permite até 1 produto") });
    expect(await rows()).toHaveLength(1);
    expect((await flags()).offersServices).toBe(false);
    // repetido não ocupa lugar
    expect(await send([priced("tinta", "100")])).toEqual({ ok: true, added: 0, skipped: ["tinta"] });
  });

  it("serviço só liga quando a pessoa marcou, com o ramo que ela viu", async () => {
    await as("casa-e-construcao");
    const paint = (name: string) => pick(name, { mode: "measure", unit: "m2", price: 2500 }, { minutes: 60, leadDays: 5 });
    expect((await send([paint("Pintura de parede")])).ok).toBe(true);
    expect(await flags()).toEqual({ offersServices: false, serviceKind: null });
    expect(paths).not.toContainEqual(["/painel", "layout"]);
    expect((await send([paint("Pintura de teto"), pick("Reforma de telhado", { mode: "quote" })], "install")).ok).toBe(true);
    expect(await flags()).toEqual({ offersServices: true, serviceKind: "install" });
    // o menu do painel inteiro muda
    expect(paths).toContainEqual(["/painel", "layout"]);
    // serviço não tem prazo de encomenda
    expect((await rows()).find((p) => p.name === "Pintura de teto")).toMatchObject({ leadTimeDays: null, measure: { unit: "m2" } });
    // ramo que não existe não liga nada
    await as("casa-e-construcao");
    await send([paint("Pintura de portão")], "constructor" as never);
    expect((await flags()).offersServices).toBe(false);
  });

  it("cobrar por hora sem ligar o serviço: diz o que falta, em vez de um erro sem saída", async () => {
    await as("casa-e-construcao");
    const hour = pick("Ajudante", { mode: "measure", unit: "hora", price: 4000 });
    const r = await send([hour]);
    expect(r).toMatchObject({ ok: false, errors: { 0: { name: expect.stringContaining("por hora ou diária") } } });
    expect(await rows()).toEqual([]);
    expect(await send([hour], "install")).toMatchObject({ ok: true, added: 1 });
    expect((await rows())[0]).toMatchObject({ price: 4000, measure: { unit: "hora" }, durationMin: null });
  });

  it("loja que já atende como serviço fica com o ramo dela, e a duração entra", async () => {
    await as("beleza", { serviceKind: "beauty" });
    expect((await send([priced("Corte", "40", { minutes: 30, leadDays: 3, returnDays: 30 })], "photo")).ok).toBe(true);
    expect(await flags()).toEqual({ offersServices: false, serviceKind: "beauty" });
    expect((await rows())[0]).toMatchObject({ name: "Corte", durationMin: 30, leadTimeDays: null, returnDays: 30, section: "Catálogo" });
  });

  it("por mês grava o preço fechado de cada duração; item comum não vira por mês", async () => {
    await as("beleza", { serviceKind: "health" });
    const months: ItemFix = { mode: "qty", packs: [{ units: 1, name: "1 mês", price: 25000 }, { units: 3, name: "3 meses", price: 60000 }] };
    expect((await send([pick("Acompanhamento", months, { monthly: { visits: 1 } }), priced("Consulta", "200")])).ok).toBe(true);
    const [plan, single] = await rows();
    expect([plan.monthly, single.monthly]).toEqual([{ visits: 1 }, null]);
    expect(readMonthly({ price: plan.price, options: plan.options, monthly: plan.monthly })).toMatchObject({ prices: { 1: 25000, 3: 60000 }, visits: 1 });
  });

  it("falta resposta: diz o campo de cada item, e nada é gravado", async () => {
    await as("acai-e-doces");
    const r = await send([priced("Cocada", "5"), priced("Quindim", ""), priced("Bolo", "abc"), priced("", "5")]);
    expect(r).toMatchObject({ ok: false, errors: { 1: { price: "Coloque o preço." }, 2: { price: expect.any(String) }, 3: { name: expect.any(String) } } });
    expect(r.ok ? {} : Object.keys(r.errors!)).toEqual(["1", "2", "3"]);
    expect(r.ok ? "" : r.message).not.toMatch(/[—–]/);
    expect(await rows()).toEqual([]);
  });

  it("entrada estranha não derruba nem passa por cima das regras", async () => {
    await as("acai-e-doces");
    for (const bad of [null, undefined, "x", {}, { picks: null }, { picks: [] }, { picks: [null] }, { picks: [7] }, { picks: ["Bolo"] }, { picks: [{}] }, { picks: [{ name: "Bolo", fix: null }] }, { picks: [{ name: "Bolo", fix: { mode: "gratis" } }] }, { picks: Array.from({ length: 13 }, (_, i) => priced(`Item ${i}`, "5")) }])
      expect((await addGuideItems(bad as unknown as GuideSave)).ok, JSON.stringify(bad)).toBe(false);
    // o preço que falta não some porque a tela deixou de perguntar
    expect((await send([pick("Cocada", { mode: "fixed" })])).ok).toBe(false);
    for (const price of [-500, 0.5, Number.NaN, 1e15]) expect((await send([pick("Cocada", { mode: "fixed", price })])).ok, String(price)).toBe(false);
    expect(await rows()).toEqual([]);
    // campos a mais não chegam ao banco
    const extra = { ...priced("Cocada", "5"), storeId: otherId, id: "x", featured: true, requiresPrescription: true, imageUrl: "https://exemplo.test/a.png", sortOrder: -9, promoPrice: 1, minutes: 9999, leadDays: 9999 };
    expect(await addGuideItems({ picks: [extra], asService: null, storeId: otherId } as unknown as GuideSave)).toMatchObject({ ok: true, added: 1 });
    expect((await rows())[0]).toMatchObject({ name: "Cocada", price: 500, featured: false, requiresPrescription: false, imageUrl: null, promoPrice: null, sortOrder: 0, durationMin: null, leadTimeDays: null });
    expect(await db.product.count({ where: { storeId: otherId } })).toBe(0);
  });

  it("remédio não entra por aqui, nem com o nome trocado na tela; farmácia é mais rígida", async () => {
    await as("casa-e-construcao");
    expect(await send([priced("Clonazepam", "30")])).toMatchObject({ ok: false, errors: { 0: { name: expect.stringContaining("receita") } } });
    await as("farmacias");
    expect(await send([priced("Zumbarex", "30")])).toMatchObject({ ok: false, errors: { 0: { name: expect.any(String) } } });
    expect(await rows()).toEqual([]);
    expect(await send([priced("Fralda", "49,90")])).toMatchObject({ ok: true, added: 1 });
  });

  it("sabor cortado no meio de um emoji não derruba a gravação", async () => {
    await as("acai-e-doces");
    const r = await send([pick("Bolo \ud83d", { mode: "fixed", price: 1500, flavors: { title: "Sabor", items: [], max: 1 } }, { description: "Bom \ud83d", asks: [{ key: "flavors", label: "Quais?", kind: "names", required: true }], answers: { flavors: `${"a".repeat(59)}🍓, morango` } })]);
    expect(r).toMatchObject({ ok: true, added: 1 });
  });
});

describe("turnOnGuideService", () => {
  it("liga só com o toque, no ramo visto, sem precisar de item", async () => {
    await as("casa-e-construcao");
    expect(await turnOnGuideService("nada" as never)).toMatchObject({ ok: false });
    expect((await flags()).offersServices).toBe(false);
    expect(await turnOnGuideService("other")).toEqual({ ok: true });
    expect(await flags()).toEqual({ offersServices: true, serviceKind: "other" });
    expect(paths).toContainEqual(["/painel", "layout"]);
    expect(await db.store.findUniqueOrThrow({ where: { id: otherId }, select: { offersServices: true } })).toEqual({ offersServices: false });
  });
  it("loja que já atende como serviço fica com o ramo dela", async () => {
    await as("beleza", { serviceKind: "beauty" });
    expect(await turnOnGuideService("other")).toEqual({ ok: true });
    expect(await flags()).toEqual({ offersServices: false, serviceKind: "beauty" });
  });
});

describe("a profissão vai junto, e o nome da loja não", () => {
  const set = (data: { name?: string; trade?: string | null; categoryOther?: string | null }) => db.store.updateMany({ where: { id: { in: [storeId, otherId] } }, data });
  it("lida do cadastro, a mesma que a tela usa", async () => {
    await db.store.updateMany({ where: { id: { in: [storeId, otherId] } }, data: { categoryId: cats.beleza, offersServices: true, serviceKind: "beauty" } });
    await set({ name: "Ateliê Lua Manicure", trade: null });
    const store = await guideStoreOf(ownerId);
    expect(store?.pack).toBe("unhas");
    expect(JSON.stringify(store)).not.toContain("Lua");
    await set({ name: "Assistente Vitest" });
    expect((await guideStoreOf(ownerId))?.pack).toBeNull();
    // salão não tem paciente
    expect(await guideStoreOf(ownerId)).toMatchObject({ discreet: false, clients: false });
  });
  it("loja de saúde é discreta, tem Pacientes e o jeito de cobrar por mês da tela dela", async () => {
    const where = { id: { in: [storeId, otherId] } };
    await db.store.updateMany({ where, data: { categoryId: cats.saude, offersServices: true, serviceKind: "health", trade: "nutri" } });
    const store = await guideStoreOf(ownerId);
    expect(store).toMatchObject({ discreet: true, clients: true, health: true });
    expect(store?.month).toEqual({ course: false, monthly: true });
    await db.store.updateMany({ where, data: { trade: null } });
  });
});
