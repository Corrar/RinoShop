/** Conferente do cadastro: só a própria loja, nada muda sem o toque dela, e desfazer volta tudo. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { ItemDraft, ItemVerdict } from "@/lib/item-check/types";

let me: { user: { id: string }; store: Record<string, unknown> } = { user: { id: "" }, store: {} };
/** o que a IA falsa responde; null = fora do ar */
let ai: ((d: ItemDraft) => ItemVerdict | null) | null = null;
const asked: string[][] = [];
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", async (orig) => ({ ...(await orig<typeof import("@/lib/billing")>()), getStoreLimits: async () => ({ maxProducts: null }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
vi.mock("@/lib/item-check/agent", async (orig) => ({
  ...(await orig<typeof import("@/lib/item-check/agent")>()),
  askItems: async (list: ItemDraft[]) => (asked.push(list.map((d) => d.name)), ai ? list.map(ai) : null),
}));

import { saveProduct } from "@/app/painel/produtos/actions";
import { applyItemFix, checkItemDraft, checkMenu, keepItem, undoItemFix } from "@/app/painel/produtos/check-actions";
import { chargeWire, emptyCharge } from "@/components/painel/charge/form";
import { chargeMode } from "@/lib/charge-mode";
import { clearCheckCache, evaluateSaved, itemProblemCounts, loadItemChecks } from "@/lib/item-check/server";
import { getDealItems } from "@/lib/deal-items";
import { createAppOrder, priceOrder } from "@/lib/orders";
import { tileSelect, toTile } from "@/lib/queries/product-tiles";
import { rateLimitStoreKey } from "@/lib/rate-limit";

const WRONG: ItemVerdict = { ok: false, reason: "Este item pode ter preço certo.", confidence: "medium", fix: { mode: "fixed" }, asks: [{ key: "price", label: "Qual é o preço?", kind: "money", value: 4000, required: true }] };
const users: string[] = [];
let storeId = "";
let otherId = "";
const SLICE = { name: "Fatias de bolo", description: "Bolos de vários sabores", price: 2300, priceType: "QUOTE", options: [{ id: "g1", name: "Embalagem", min: 0, max: 1, choices: [{ id: "c1", name: "Caixa", price: 500 }] }], questions: [{ id: "q1", label: "Para que dia?", kind: "text", required: false }] };
const DOUBT = { name: "Torta especial da casa", price: 4000, priceType: "QUOTE" };
const make = (data: Partial<Prisma.ProductUncheckedCreateInput>, store = storeId) => db.product.create({ data: { storeId: store, name: "Item", price: 1000, section: "Doces", ...data } });
const read = (id: string) => db.product.findUniqueOrThrow({ where: { id } });
const row = (id: string) => db.itemCheck.findUnique({ where: { productId: id } });
const viewOf = async (id: string) => (await loadItemChecks(me.store as never)).items.find((i) => i.id === id);

async function newStore(name: string) {
  const category = await db.category.findFirstOrThrow({ where: { slug: "acai-e-doces" }, select: { id: true } });
  const owner = (await db.user.create({ data: { name, email: `confere-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  users.push(owner);
  const s = await db.store.create({ data: { slug: `confere-${randomUUID().slice(0, 8)}`, ownerId: owner, categoryId: category.id, name, offersServices: false, status: "ACTIVE" } });
  return { owner, id: s.id };
}
const quotaKeys = () => [`item-check:${me.user.id}`, `item-check-back:${me.user.id}`];
const used = async () => (await db.rateLimit.findUnique({ where: { key: rateLimitStoreKey(quotaKeys()[0]) } }))?.count ?? 0;

beforeAll(async () => {
  process.env.ANTHROPIC_API_KEY = "chave-falsa-do-teste";
  const a = await newStore("Confere Vitest");
  const b = await newStore("Outra Vitest");
  [storeId, otherId] = [a.id, b.id];
  me = { user: { id: a.owner }, store: { ...(await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) } };
});
beforeEach(async () => {
  ai = null;
  asked.length = 0;
  clearCheckCache();
  await db.product.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.rateLimit.deleteMany({ where: { key: { in: quotaKeys().map(rateLimitStoreKey) } } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.rateLimit.deleteMany({ where: { key: { in: quotaKeys().map(rateLimitStoreKey) } } });
  await db.$disconnect();
});

describe("combo em que o cliente monta cada um", () => {
  it("com preço por tamanho, avisa quanto muda e não arruma num toque", async () => {
    const size = (choices: [string, number][], over = {}) => ({ id: "t", name: "Tamanho", min: 1, max: 1, choices: choices.map(([name, price], n) => ({ id: `t${n}`, name, price })), ...over });
    const p = await make({ name: "Combo 2 açaís", price: 2500, options: [size([["300 ml", 0], ["500 ml", 1000]], { role: "flavor" })] });
    const v = (await viewOf(p.id))!;
    expect(v.verdict.care).toMatch(/35,00 e passa a ir de .*45,00/);
    expect(await applyItemFix(p.id, v.digest, {})).toMatchObject({ ok: false, message: expect.stringContaining("Abra o cadastro") });
    expect((await read(p.id)).build).toBeNull();
  });
  it("nas listas e no painel de promoções, o preço do tamanho conta em cada um", async () => {
    const p = await make({ name: "Combo 2 açaís", price: 0, build: { units: 2, name: "Açaí" }, options: [{ id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "300 ml", price: 1500 }, { id: "g", name: "500 ml", price: 2000 }] }] });
    const row = await db.product.findUniqueOrThrow({ where: { id: p.id }, select: tileSelect });
    expect(toTile(row, new Date())).toMatchObject({ price: 3000, priceType: "FROM" });
    expect(await getDealItems(storeId)).toMatchObject([{ id: p.id, price: 3000, top: 4000 }]);
    await db.store.update({ where: { id: storeId }, data: { pickupAvailable: true } });
    expect(await priceOrder({ storeId, mode: "PICKUP", coupon: null, lines: [{ productId: p.id, qty: 1, note: "", options: ["m1-p", "m2-p"] }] } as never)).toMatchObject({ subtotal: 3000 });
  });
  const ACAI = { name: "Combo 2 açaís", price: 3000, stock: 4, options: [{ id: "g1", name: "Adicionais", min: 0, max: 2, choices: [{ id: "c1", name: "Granola", price: 0 }, { id: "c2", name: "Banana", price: 200 }] }] };
  it("avisa, arruma só isso e desfazer volta ao item comum", async () => {
    const p = await make(ACAI);
    const v = (await viewOf(p.id))!;
    expect(v.verdict.fix).toEqual({ mode: "fixed", build: { units: 2, name: "Açaí" } });
    expect(v.loses).toBeNull();
    expect(await applyItemFix(p.id, v.digest, {})).toEqual({ ok: true });
    const now = await read(p.id);
    expect(now).toMatchObject({ build: { units: 2, name: "Açaí" }, price: 3000, stock: 4, options: ACAI.options });
    expect(await viewOf(p.id)).toBeUndefined();
    expect(await undoItemFix(p.id)).toEqual({ ok: true });
    expect((await read(p.id)).build).toBeNull();
    expect((await viewOf(p.id))?.digest).toBe(v.digest);
  });
  it("“Está certo assim” vale, e item já ligado não é acusado", async () => {
    const [a, b] = [await make(ACAI), await make({ ...ACAI, build: { units: 2, name: "Açaí" } })];
    expect(await viewOf(b.id)).toBeUndefined();
    expect(await keepItem(a.id, (await viewOf(a.id))!.digest)).toEqual({ ok: true });
    expect(await viewOf(a.id)).toBeUndefined();
  });
  it("desfazer guardado antes de o campo existir continua valendo", async () => {
    const p = await make(SLICE);
    const v = (await viewOf(p.id))!;
    expect((await applyItemFix(p.id, v.digest, { flavors: "Ninho, Coco" })).ok).toBe(true);
    const undo = (await row(p.id))!.undo as { before: Record<string, unknown>; after: Record<string, unknown> };
    delete undo.before.build;
    delete undo.after.build;
    await db.itemCheck.update({ where: { productId: p.id }, data: { undo: undo as Prisma.InputJsonValue } });
    expect(await undoItemFix(p.id)).toEqual({ ok: true });
    expect(await read(p.id)).toMatchObject({ priceType: "QUOTE", price: 2300, build: null });
  });
});

describe("arrumar e desfazer", () => {
  it("arruma só o jeito de cobrar, e desfazer volta exatamente como era", async () => {
    const p = await make({ ...SLICE, imageUrl: "/x.png", featured: true, stock: 7, section: "Bolos" });
    const v = await viewOf(p.id);
    expect(v?.before.price).toMatch(/^Sob orçamento/);
    expect(v?.after.how).toBe("Preço fixo");
    // falta resposta: diz o campo e não muda nada
    expect(await applyItemFix(p.id, v!.digest, {})).toMatchObject({ ok: false, errors: { flavors: expect.any(String) } });
    expect((await read(p.id)).priceType).toBe("QUOTE");
    expect(await applyItemFix(p.id, v!.digest, { price: "24", flavors: "Ninho, Coco" })).toMatchObject({ ok: true });
    const now = await read(p.id);
    expect(now).toMatchObject({ price: 2400, priceType: "FIXED", imageUrl: "/x.png", featured: true, stock: 7, section: "Bolos", name: SLICE.name, description: SLICE.description, questions: [] });
    expect((now.options as { name: string }[]).map((g) => g.name)).toEqual(["Embalagem", "Sabor"]);
    expect(await viewOf(p.id)).toBeUndefined();
    expect(await undoItemFix(p.id)).toMatchObject({ ok: true });
    // tudo igual, menos a hora da última mudança
    expect({ ...(await read(p.id)), updatedAt: p.updatedAt }).toEqual(p);
    expect(await viewOf(p.id)).toBeDefined();
    // desfazer de novo não tem o que desfazer
    expect((await undoItemFix(p.id)).ok).toBe(false);
  });
  it("por kg limpa o estoque e o desfazer devolve", async () => {
    const p = await make({ name: "Doce de leite (kg)", price: 6000, stock: 4, promoPrice: 5000 });
    await applyItemFix(p.id, (await viewOf(p.id))!.digest, {});
    expect(await read(p.id)).toMatchObject({ stock: null, promoPrice: 5000, measure: { unit: "kg" } });
    await undoItemFix(p.id);
    expect(await read(p.id)).toMatchObject({ stock: 4, promoPrice: 5000, measure: null });
  });
  it("mudou depois de arrumar: desfazer não passa por cima", async () => {
    const p = await make(SLICE);
    await applyItemFix(p.id, (await viewOf(p.id))!.digest, { flavors: "Ninho, Coco" });
    await db.product.update({ where: { id: p.id }, data: { price: 3000 } });
    expect((await undoItemFix(p.id)).ok).toBe(false);
    expect((await read(p.id)).price).toBe(3000);
  });
  it("item mudou entre abrir a tela e tocar: não arruma às cegas", async () => {
    const p = await make(SLICE);
    const digest = (await viewOf(p.id))!.digest;
    await db.product.update({ where: { id: p.id }, data: { price: 9900 } });
    expect((await applyItemFix(p.id, digest, { flavors: "Ninho, Coco" })).ok).toBe(false);
    expect((await read(p.id)).price).toBe(9900);
  });
  it("prêmio do cartão fidelidade ou parte de combo não vira por quantidade", async () => {
    const p = await make({ name: "Doce de leite (kg)", price: 6000 });
    const digest = (await viewOf(p.id))!.digest;
    await db.product.create({ data: { storeId, name: "Combo", price: 5000, comboItems: [{ productId: p.id, qty: 2 }] } });
    expect(await applyItemFix(p.id, digest, {})).toMatchObject({ ok: false, message: expect.stringMatching(/combo/) });
    await db.product.deleteMany({ where: { storeId, name: "Combo" } });
    const store = me.store;
    me.store = { ...store, loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: p.id };
    expect(await applyItemFix(p.id, digest, {})).toMatchObject({ ok: false, message: expect.stringMatching(/prêmio/) });
    me.store = store;
    expect((await read(p.id)).measure).toBeNull();
  });
});

describe("tentando quebrar", () => {
  const LIB = { id: "adic", lib: "grupo-da-loja", name: "Extras", min: 0, max: 2, choices: [{ id: "x1", name: "Vela", price: 300 }, { id: "x2", name: "Topo", price: 900, off: true }] };
  it("promoção, horário, prazo, adicionais da loja e “à venda” ficam", async () => {
    const saleHours = { days: [2], from: "11:00", to: "14:00" };
    const p = await make({ name: "Bolo no pote", description: "Sabores: ninho e coco", price: 1500, promoPrice: 1200, leadTimeDays: 3, serves: 2, stock: 9, available: false, saleHours, options: [LIB], durationMin: 30, tags: "bolo", sortOrder: 7 });
    expect(await applyItemFix(p.id, (await viewOf(p.id))!.digest, {})).toEqual({ ok: true });
    const now = await read(p.id);
    expect({ ...now, options: null, updatedAt: null }).toEqual({ ...p, options: null, updatedAt: null });
    expect(now.options).toEqual([LIB, expect.objectContaining({ name: "Sabor", min: 1, max: 1 })]);
  });
  it("o que sai com o jeito novo é dito antes", async () => {
    const p = await make({ name: "Doce de leite (kg)", price: 6000, stock: 4 });
    expect((await viewOf(p.id))!.loses).toBe("Sai deste item: o estoque.");
    const q = await make(SLICE);
    expect((await viewOf(q.id))!.loses).toBeNull();
  });
  it("dois toques em Arrumar: só um vale, e o item não ganha a lista duas vezes", async () => {
    const p = await make(SLICE);
    const { digest } = (await viewOf(p.id))!;
    const r = await Promise.all([1, 2, 3].map(() => applyItemFix(p.id, digest, { flavors: "Ninho, Coco" })));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(((await read(p.id)).options as { name: string }[]).map((g) => g.name)).toEqual(["Embalagem", "Sabor"]);
    const u = await Promise.all([undoItemFix(p.id), undoItemFix(p.id)]);
    expect(u.filter((x) => x.ok)).toHaveLength(1);
    expect((await read(p.id)).options).toEqual(p.options);
  });
  it("pedido no meio baixou o estoque: desfazer não devolve o que foi vendido", async () => {
    const p = await make({ name: "Bolo no pote", description: "Sabores: ninho e coco", price: 1500, stock: 9 });
    await applyItemFix(p.id, (await viewOf(p.id))!.digest, {});
    await db.product.update({ where: { id: p.id }, data: { stock: { decrement: 2 } } });
    expect(await undoItemFix(p.id)).toEqual({ ok: true });
    expect(await read(p.id)).toMatchObject({ stock: 7, options: [] });
  });
  it("entrou em combo ou virou prêmio depois de arrumar: desfazer não quebra os dois", async () => {
    const p = await make({ name: "Marmita", price: 0, priceType: "QUOTE" });
    expect(await applyItemFix(p.id, (await viewOf(p.id))!.digest, { price: "20" })).toEqual({ ok: true });
    const combo = await db.product.create({ data: { storeId, name: "Combo", price: 5000, comboItems: [{ productId: p.id, qty: 2 }] } });
    expect(await undoItemFix(p.id)).toMatchObject({ ok: false, message: expect.stringMatching(/combo/) });
    await db.product.delete({ where: { id: combo.id } });
    const store = me.store;
    me.store = { ...store, loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: p.id };
    expect(await undoItemFix(p.id)).toMatchObject({ ok: false, message: expect.stringMatching(/prêmio/) });
    me.store = store;
    expect(await read(p.id)).toMatchObject({ price: 2000, priceType: "FIXED" });
    expect(await undoItemFix(p.id)).toEqual({ ok: true });
  });
  it("prêmio do cartão não vira “a partir de” nem orçamento: o cliente perderia o prêmio", async () => {
    const p = await make({ name: "Escova (a partir de)", price: 5000 });
    const store = me.store;
    me.store = { ...store, loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: p.id };
    expect(await applyItemFix(p.id, (await viewOf(p.id))!.digest, {})).toMatchObject({ ok: false, message: expect.stringMatching(/prêmio/) });
    me.store = store;
    expect((await read(p.id)).priceType).toBe("FIXED");
  });
  it("veredito da IA que apagaria o preço de cada tamanho é recusado, mesmo já guardado", async () => {
    const options = [{ id: "f", name: "Tamanho", role: "flavor", min: 1, max: 1, choices: [{ id: "a", name: "P", price: 0 }, { id: "b", name: "G", price: 2000 }] }];
    const p = await make({ name: "Torta, bolo e doces da casa", price: 4000, options });
    ai = () => WRONG;
    await checkMenu();
    const v = await viewOf(p.id);
    if (v) expect((await applyItemFix(p.id, v.digest, {})).ok).toBe(false);
    expect((await read(p.id)).options).toEqual(options);
  });
  it("resposta estranha no lugar do preço ou da lista não grava nada", async () => {
    const p = await make(SLICE);
    const { digest } = (await viewOf(p.id))!;
    for (const a of [{ price: "-5", flavors: "a, b" }, { price: "0", flavors: "a, b" }, { price: "1e9", flavors: "a, b" }, { price: "99999999999", flavors: "a, b" }, { price: "R$ 23 cada", flavors: "a, b" }, { flavors: "Ninho" }, { flavors: "Ninho, ninho" }, { flavors: Array.from({ length: 200 }, (_, i) => `s${i}`).join(",") }, null, "x", { flavors: { a: 1 }, __proto__: { price: "1" } }]) expect((await applyItemFix(p.id, digest, a as never)).ok, JSON.stringify(a)).toBe(false);
    expect({ ...(await read(p.id)), updatedAt: p.updatedAt }).toEqual(p);
  });
});

describe("sacola aberta no celular do cliente", () => {
  const order = (productId: string, over: object = {}) => priceOrder({ storeId, mode: "PICKUP", coupon: null, lines: [{ productId, qty: 1, note: "", ...over }] } as never);
  const refused = async (run: Promise<unknown>) => (await run.then(() => null, (e: Error) => e.message)) ?? "PASSOU";
  beforeAll(async () => void (await db.store.update({ where: { id: storeId }, data: { pickupAvailable: true } })));

  it("era orçamento e ganhou preço e sabor: o pedido antigo pede para escolher, não sai sem o sabor", async () => {
    const p = await make({ ...SLICE, options: [], questions: [] });
    expect(await applyItemFix(p.id, (await viewOf(p.id))!.digest, { flavors: "Ninho, Coco" })).toEqual({ ok: true });
    expect(await refused(order(p.id))).toMatch(/sabor|escolh/i);
    const id = ((await read(p.id)).options as { choices: { id: string }[] }[])[0].choices[1].id;
    expect(await order(p.id, { options: [id] })).toMatchObject({ subtotal: 2300 });
  });
  it("era orçamento e ganhou preço: quem viu total zero não é cobrado sem ver o preço novo", async () => {
    const p = await make({ name: "Marmita", price: 0, priceType: "QUOTE" });
    const send = (expectedTotal: number) =>
      createAppOrder({ idemKey: randomUUID(), storeId, lines: [{ productId: p.id, qty: 1, note: "" }], mode: "PICKUP", coupon: null, customer: { name: "Ana", phone: "18990001000", address: "", reference: "" }, payment: "CASH", changeFor: null, expectedTotal } as never, me.user.id);
    expect(await applyItemFix(p.id, (await viewOf(p.id))!.digest, { price: "20" })).toEqual({ ok: true });
    expect(await refused(send(0))).toMatch(/preço|valor|total/i);
    expect(await db.order.count({ where: { storeId } })).toBe(0);
    await send(2000);
    expect(await db.order.findFirstOrThrow({ where: { storeId } })).toMatchObject({ total: 2000 });
    await db.order.deleteMany({ where: { storeId } });
  });
  it("era preço fixo e virou kg: 1 unidade não vira 1 kg", async () => {
    const p = await make({ name: "Doce de leite (kg)", price: 6000 });
    await order(p.id);
    expect(await applyItemFix(p.id, (await viewOf(p.id))!.digest, {})).toEqual({ ok: true });
    expect(await refused(order(p.id))).not.toBe("PASSOU");
    expect(await order(p.id, { amount: 1500, unit: "kg" })).toMatchObject({ subtotal: 9000 });
  });
  it("desfazer com a sacola aberta: o sabor que sumiu é recusado", async () => {
    const p = await make({ name: "Bolo no pote", description: "Sabores: ninho e coco", price: 1500 });
    await applyItemFix(p.id, (await viewOf(p.id))!.digest, {});
    const id = ((await read(p.id)).options as { choices: { id: string }[] }[])[0].choices[0].id;
    await order(p.id, { options: [id] });
    await undoItemFix(p.id);
    expect(await refused(order(p.id, { options: [id] }))).not.toBe("PASSOU");
  });
});

describe("outra loja", () => {
  it("não vê, não arruma, não desfaz e não marca", async () => {
    const p = await make(SLICE, otherId);
    expect(await viewOf(p.id)).toBeUndefined();
    for (const r of [await applyItemFix(p.id, "x", {}), await undoItemFix(p.id), await keepItem(p.id, "x")]) expect(r).toMatchObject({ ok: false });
    expect(await read(p.id)).toEqual(p);
    expect(await row(p.id)).toBeNull();
    ai = () => WRONG;
    await checkMenu();
    expect(asked).toEqual([]);
  });
});

describe("está certo assim", () => {
  it("não avisa de novo, até o item mudar", async () => {
    const p = await make(SLICE);
    const digest = (await viewOf(p.id))!.digest;
    expect(await keepItem(p.id, digest)).toEqual({ ok: true });
    expect(await viewOf(p.id)).toBeUndefined();
    expect((await itemProblemCounts([storeId])).get(storeId) ?? 0).toBe(0);
    // foto, estoque e seção não mudam a avaliação
    await db.product.update({ where: { id: p.id }, data: { imageUrl: "/y.png", stock: 3, section: "Outra", available: false } });
    expect(await viewOf(p.id)).toBeUndefined();
    await db.product.update({ where: { id: p.id }, data: { price: 2500 } });
    expect(await viewOf(p.id)).toBeDefined();
  });
  it("código velho não marca", async () => {
    const p = await make(SLICE);
    expect((await keepItem(p.id, "velho")).ok).toBe(false);
    expect(await viewOf(p.id)).toBeDefined();
  });
});

describe("conferir o cardápio", () => {
  it("a IA vê só os duvidosos, uma vez, e o resultado fica guardado", async () => {
    await make(SLICE);
    await make({ name: "Café expresso", price: 500 });
    const p = await make(DOUBT);
    expect((await loadItemChecks(me.store as never)).pending).toBe(1);
    ai = () => WRONG;
    const r = await checkMenu();
    expect(asked).toEqual([[DOUBT.name]]);
    expect(r).toMatchObject({ pending: 0, failed: false });
    expect(r.items.map((i) => i.id)).toContain(p.id);
    await checkMenu();
    expect(asked).toHaveLength(1);
    expect((await itemProblemCounts([storeId, otherId])).get(storeId)).toBe(2);
    // arruma o que a IA achou: a loja confirma o preço
    const v = (await viewOf(p.id))!;
    expect(await applyItemFix(p.id, v.digest, {})).toMatchObject({ ok: true });
    expect(await read(p.id)).toMatchObject({ price: 4000, priceType: "FIXED" });
  });
  it("IA fora do ar: diz que falhou, não guarda nada e devolve a cota", async () => {
    const p = await make(DOUBT);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await checkMenu()).toMatchObject({ pending: 1, failed: true });
    expect(await row(p.id)).toBeNull();
    expect(await used()).toBe(0);
    ai = () => ({ ok: true });
    expect(await checkMenu()).toMatchObject({ pending: 0, failed: false });
    expect(await used()).toBe(1);
  });
  it("mais de 20 vai em partes", async () => {
    for (let i = 0; i < 23; i++) await make({ ...DOUBT, name: `Torta especial ${String.fromCharCode(65 + i)}` });
    ai = () => ({ ok: true });
    expect(await checkMenu()).toMatchObject({ pending: 3 });
    expect(await checkMenu()).toMatchObject({ pending: 0 });
    expect(asked.map((a) => a.length)).toEqual([20, 3]);
  });
  it("curso, combo e remédio com receita ficam de fora", async () => {
    await make({ ...SLICE, requiresPrescription: true });
    await make({ ...SLICE, comboItems: [{ productId: "x", qty: 2 }] });
    expect(await loadItemChecks(me.store as never)).toEqual({ items: [], pending: 0 });
  });
});

describe("antes de salvar", () => {
  const wire = (price: string, mode: "quote" | "fixed" = "quote") => {
    const f = emptyCharge("sweets", mode);
    if (mode === "quote") f.quote = { on: true, price };
    else f.fixed.price = price;
    return JSON.stringify(chargeWire(f, "sweets"));
  };
  it("caso claro responde sem IA; formulário com erro não atrapalha", async () => {
    const r = await checkItemDraft({ name: SLICE.name, description: SLICE.description, charge: wire("23"), options: "[]", questions: "[]" });
    expect(r.verdict).toMatchObject({ ok: false, fix: { mode: "fixed" } });
    expect(r.after?.how).toBe("Preço fixo");
    expect(asked).toEqual([]);
    for (const bad of [{ charge: "{" }, { options: "{" }, { questions: "x" }, { charge: wire("", "fixed") }]) expect((await checkItemDraft({ name: "Bolo", description: "", charge: wire("23"), options: "[]", questions: "[]", ...bad })).verdict.ok).toBe(true);
    expect((await checkItemDraft(null as never)).verdict.ok).toBe(true);
  });
  it("duvidoso pergunta à IA uma vez; fora do ar, salva normal", async () => {
    const d = { name: DOUBT.name, description: "", charge: wire("40"), options: "[]", questions: "[]" };
    expect((await checkItemDraft(d)).verdict).toEqual({ ok: true });
    ai = () => WRONG;
    expect((await checkItemDraft(d)).verdict.ok).toBe(false);
    expect((await checkItemDraft(d)).verdict.ok).toBe(false);
    expect(asked).toHaveLength(2);
  });
  it("cota no fim: não chama a IA e não segura", async () => {
    ai = () => WRONG;
    await db.rateLimit.create({ data: { key: rateLimitStoreKey(quotaKeys()[0]), count: 9999, resetAt: new Date(Date.now() + 3_600_000) } });
    expect((await checkItemDraft({ name: DOUBT.name, description: "", charge: wire("40"), options: "[]", questions: "[]" })).verdict).toEqual({ ok: true });
    expect(asked).toEqual([]);
  });
});

describe("ao salvar", () => {
  const send = (over: Record<string, string> = {}) => {
    const f = emptyCharge("sweets", "quote");
    f.quote = { on: true, price: "40" };
    const fd = new FormData();
    const base = { name: DOUBT.name, description: "", imageUrl: "", section: "Doces", tags: "", available: "on", options: "[]", charge: JSON.stringify(chargeWire(f, "sweets")) };
    for (const [k, v] of Object.entries({ ...base, ...over })) fd.set(k, v);
    return saveProduct(null, fd).catch((e: { to?: string }) => {
      if (!e.to) throw e;
      return e.to;
    });
  };
  const last = () => db.product.findFirstOrThrow({ where: { storeId }, orderBy: { createdAt: "desc" } });
  it("“Salvar assim mesmo” não avisa mais daquele jeito", async () => {
    await send({ name: SLICE.name, description: SLICE.description, itemCheck: "keep" });
    const p = await last();
    expect(await row(p.id)).toMatchObject({ keep: true });
    expect(await viewOf(p.id)).toBeUndefined();
  });
  it("sem a marca, o duvidoso é avaliado depois, sem segurar o salvar", async () => {
    ai = () => WRONG;
    expect(await send()).toMatch(/^\/painel\/produtos/);
    const p = await last();
    await vi.waitFor(async () => expect((await row(p.id))?.verdict).toMatchObject({ ok: false }));
  });
  it("avaliação depois de salvar não vale se o item mudou no meio", async () => {
    const p = await make(DOUBT);
    ai = () => WRONG;
    await evaluateSaved(storeId, p.id);
    await db.product.update({ where: { id: p.id }, data: { price: 5500 } });
    expect(await viewOf(p.id)).toBeUndefined();
    expect(chargeMode(await read(p.id))).toBe("quote");
  });
});

it("apagar o item apaga a avaliação", async () => {
  const p = await make(SLICE);
  await keepItem(p.id, (await viewOf(p.id))!.digest);
  await db.product.delete({ where: { id: p.id } });
  expect(await row(p.id)).toBeNull();
});
