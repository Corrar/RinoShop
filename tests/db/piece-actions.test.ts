/** "Vendi", "Desfazer" e "Repor" da lista Peças: dono certo, dois toques, pedido no meio e peça antiga. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const alerted: string[][] = [];
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void alerted.push(ids) }));
const session = { userId: "" };
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => {
    const store = await db.store.findFirst({ where: { ownerId: session.userId }, include: { category: true } });
    if (!store) throw new Error("sem loja");
    return { user: { id: session.userId }, store };
  },
}));

const { restockPiece, sellPiece, undoPiece } = await import("@/app/painel/produtos/piece-actions");
const { loadVariants, setVariants, sellAtCounter } = await import("@/lib/variants-server");
const { variantAxes } = await import("@/lib/variants");
const { saveMenuOrder } = await import("@/app/painel/produtos/actions");
const { shopGroups } = await import("@/lib/fashion-list");

const TAG = `roupapecas-${randomUUID().slice(0, 8)}`;
const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const size = (axis: boolean, ...ids: string[]) => ({ id: "tam", name: "Tamanho", min: 1, max: 1, ...(axis ? { axis: "size" } : {}), choices: ids.map(choice) });
const v = (s: string, q: number, c = "") => ({ s, c, q });
const users: string[] = [];
let loja: { id: string; slug: string };

beforeAll(async () => {
  const cat = await db.category.upsert({ where: { slug: "moda" }, update: {}, create: { slug: "moda", name: "Moda" }, select: { id: true } });
  for (const n of [1, 2]) {
    const u = await db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    users.push(u.id);
    const s = await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: u.id, categoryId: cat.id, name: "Boutique da Praça", status: "ACTIVE" }, select: { id: true, slug: true } });
    if (n === 1) loja = s;
  }
});
beforeEach(() => {
  session.userId = users[0];
  alerted.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
});

async function piece(grid: ReturnType<typeof v>[] | null, over: Record<string, unknown> = {}) {
  const p = await db.product.create({ data: { storeId: loja.id, name: "Vestido", price: 9900, options: [size(true, "p", "m")], ...over } as never, select: { id: true } });
  if (grid) await db.$transaction((tx) => setVariants(tx, p.id, grid));
  return p.id;
}
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id }, select: { stock: true, available: true, options: true } });
/** o que ficou guardado para saber o que gira */
const spun = async (productId: string) => (await db.pieceMove.findMany({ where: { productId }, orderBy: { sizeId: "asc" } })).map((m) => ({ kind: m.kind, s: m.sizeId, q: m.qty }));
const grid = async (id: string) => Object.fromEntries(((await loadVariants([id])).get(id) ?? []).map((x) => [x.s, x.q]));

describe("Vendi", () => {
  it("baixa uma, devolve os números novos e o Desfazer volta uma vez só", async () => {
    const id = await piece([v("p", 1), v("m", 2)]);
    const r = await sellPiece(id, { s: "p", c: "" });
    expect(r).toMatchObject({ ok: true, stock: 2, left: 0 });
    if (!r.ok) return;
    expect(await spun(id)).toEqual([{ kind: "COUNTER", s: "p", q: 1 }]);
    expect(await undoPiece(id, { s: "p", c: "" }, r.sale)).toMatchObject({ ok: true, stock: 3 });
    expect(await undoPiece(id, { s: "p", c: "" }, r.sale)).toMatchObject({ ok: true, stock: 3 });
    expect(await grid(id)).toEqual({ p: 1, m: 2 });
    expect(await spun(id)).toEqual([]);
  });
  it("a que estava fora da loja: o Desfazer devolve a unidade, e ela continua guardada", async () => {
    const id = await piece([v("p", 1), v("m", 0)]);
    await db.product.update({ where: { id }, data: { available: false } });
    const r = await sellPiece(id, { s: "p", c: "" });
    expect(r.ok && (await undoPiece(id, { s: "p", c: "" }, r.sale))).toMatchObject({ ok: true, stock: 1 });
    expect(await row(id)).toMatchObject({ stock: 1, available: false });
    expect([alerted, await spun(id)]).toEqual([[], []]);
  });
  it("outra loja não vende nem repõe a peça desta", async () => {
    const id = await piece([v("p", 1), v("m", 0)]);
    session.userId = users[1];
    expect(await sellPiece(id, { s: "p", c: "" })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await restockPiece(id, { variants: [v("p", 9), v("m", 9)], before: [] })).toMatchObject({ ok: false });
    expect(await grid(id)).toEqual({ p: 1, m: 0 });
  });
  it("a última foi num pedido: recusa e traz o que sobrou", async () => {
    const id = await piece([v("p", 1), v("m", 1)]);
    await sellAtCounter(loja, id, { s: "p", c: "" });
    const r = await sellPiece(id, { s: "p", c: "" });
    expect(r).toMatchObject({ ok: false, code: "GONE", stock: 1 });
    expect(!r.ok && r.variants).toEqual(expect.arrayContaining([v("p", 0), v("m", 1)]));
  });
});

describe("Repor", () => {
  it("guarda por tamanho o que chegou e o que a contagem baixou", async () => {
    const id = await piece([v("p", 1), v("m", 4)]);
    expect(await restockPiece(id, { variants: [v("p", 5), v("m", 2)], before: [v("p", 1), v("m", 4)] })).toMatchObject({ ok: true });
    expect(await spun(id)).toEqual([{ kind: "ADJUST", s: "m", q: 2 }, { kind: "RESTOCK", s: "p", q: 4 }]);
    const one = await piece(null, { options: [], stock: 2 });
    await restockPiece(one, { stock: 5, before: 2 });
    await restockPiece(one, { stock: 1, before: 5 });
    expect(await spun(one)).toEqual(expect.arrayContaining([{ kind: "RESTOCK", s: "", q: 3 }, { kind: "ADJUST", s: "", q: 4 }]));
    // salvou sem mudar nada
    await restockPiece(one, { stock: 1, before: 1 });
    expect(await spun(one)).toHaveLength(2);
  });
  it("a primeira contagem da peça não é reposição", async () => {
    const [sizes, one] = [await piece(null), await piece(null, { options: [] })];
    expect(await restockPiece(sizes, { variants: [v("p", 1), v("m", 2)], before: [] })).toMatchObject({ ok: true, stock: 3 });
    expect(await restockPiece(one, { stock: 5, before: null })).toMatchObject({ ok: true, stock: 5 });
    expect([await spun(sizes), await spun(one)]).toEqual([[], []]);
  });
  it("a vendida volta à venda e quem pediu aviso é avisado", async () => {
    const id = await piece([v("p", 0), v("m", 0)]);
    expect((await row(id)).available).toBe(false);
    expect(await restockPiece(id, { variants: [v("p", 2), v("m", 0)], before: [v("p", 0), v("m", 0)] })).toMatchObject({ ok: true, stock: 2 });
    expect(await row(id)).toMatchObject({ stock: 2, available: true });
    expect(alerted).toEqual([[id]]);
  });
  it("pedido que chegou com a folha aberta não é desfeito", async () => {
    const id = await piece([v("p", 3), v("m", 1)]);
    const before = [v("p", 3), v("m", 1)];
    await sellAtCounter(loja, id, { s: "p", c: "" });
    expect(await restockPiece(id, { variants: [v("p", 3), v("m", 5)], before })).toMatchObject({ ok: true, stock: 7 });
    expect(await grid(id)).toEqual({ p: 2, m: 5 });
  });
  it("tamanho que entrou em outro aparelho não é zerado: a folha precisa abrir de novo", async () => {
    const id = await piece([v("p", 1), v("m", 4)]);
    expect(await restockPiece(id, { variants: [v("p", 2)], before: [v("p", 1)] })).toMatchObject({ ok: false, message: expect.stringMatching(/mudou/) });
    expect(await grid(id)).toEqual({ p: 1, m: 4 });
  });
  it("peça antiga com Tamanho sem quantidade: passa a contar, com os mesmos ids", async () => {
    const id = await piece(null, { options: [size(false, "p", "m"), { id: "emb", name: "Embrulho", min: 0, max: 1, choices: [choice("sim")] }], stock: 5 });
    expect(await restockPiece(id, { variants: [v("p", 1), v("m", 2)], before: [] })).toMatchObject({ ok: true, stock: 3 });
    const p = await row(id);
    expect(p.stock).toBe(3);
    expect(variantAxes(p.options).size).toMatchObject({ id: "tam", choices: [{ id: "p" }, { id: "m" }] });
    expect(p.options).toHaveLength(2);
  });
  it("na primeira contagem, o tamanho marcado antes como acabou volta: quem diz isso agora é a quantidade", async () => {
    const options = [{ ...size(false, "p", "m"), choices: [choice("p"), { ...choice("m"), off: true }] }, { id: "emb", name: "Embrulho", min: 0, max: 1, choices: [{ ...choice("sim"), off: true }] }];
    const id = await piece(null, { options });
    expect(await restockPiece(id, { variants: [v("p", 0), v("m", 2)], before: [] })).toMatchObject({ ok: true, stock: 2 });
    const [tam, emb] = (await row(id)).options as { choices: { off?: boolean }[] }[];
    expect(tam.choices.map((c) => c.off ?? false)).toEqual([false, false]);
    // o embrulho não tem quantidade: segue como a loja deixou
    expect(emb.choices[0].off).toBe(true);
  });
  it("tamanho único: só a quantidade; sem mexer, o pedido do meio vale", async () => {
    const id = await piece(null, { options: [], stock: 4 });
    expect(await restockPiece(id, { stock: 6, before: 4 })).toMatchObject({ ok: true, stock: 6 });
    await sellAtCounter(loja, id, null);
    expect(await restockPiece(id, { stock: 6, before: 6 })).toMatchObject({ ok: true, stock: 5 });
    expect(await restockPiece(id, { stock: 0, before: 5 })).toMatchObject({ ok: true, stock: 0 });
    expect(await row(id)).toMatchObject({ stock: 0, available: false });
    expect(await restockPiece(id, { stock: 2, before: 0 })).toMatchObject({ ok: true, stock: 2 });
    expect((await row(id)).available).toBe(true);
  });
  it("quantidade única não passa por cima de quem conta por tamanho", async () => {
    const id = await piece([v("p", 1), v("m", 4)]);
    expect(await restockPiece(id, { stock: 99, before: 5 })).toMatchObject({ ok: false });
    expect((await row(id)).stock).toBe(5);
  });
  it("encomenda, orçamento e peça que está num combo não ganham quantidade por tamanho", async () => {
    const sob = await piece(null, { leadTimeDays: 5 });
    expect(await restockPiece(sob, { variants: [v("p", 1), v("m", 1)], before: [] })).toMatchObject({ ok: false });
    const part = await piece(null);
    await piece(null, { options: [], comboItems: [{ productId: part, qty: 2 }] });
    expect(await restockPiece(part, { variants: [v("p", 1), v("m", 1)], before: [] })).toMatchObject({ ok: false, message: expect.stringMatching(/combo/) });
    expect(await grid(part)).toEqual({});
  });
  it("lixo não quebra nem grava", async () => {
    const id = await piece([v("p", 1), v("m", 1)]);
    for (const bad of [null, {}, { variants: "x" }, { stock: -1, before: null }, { stock: 1.5, before: null }]) expect(await restockPiece(id, bad as never)).toMatchObject({ ok: false });
    expect(await grid(id)).toEqual({ p: 1, m: 1 });
  });
});

describe("Organizar", () => {
  it("salva o que a tela mostra, e a seção que ninguém arrumou continua com a novidade na frente", async () => {
    await db.product.deleteMany({ where: { storeId: loja.id } });
    const make = async (name: string, section: string, days: number, sortOrder: number) => (await piece(null, { name, section, createdAt: new Date(Date.now() - days * 86_400_000), sortOrder }));
    const [a, b, c, s1, s2] = [await make("a", "Vestidos", 9, 0), await make("b", "Vestidos", 5, 1), await make("c", "Vestidos", 1, 2), await make("s1", "Saias", 9, 3), await make("s2", "Saias", 2, 4)];
    const shop = async () => shopGroups(await db.product.findMany({ where: { storeId: loja.id }, orderBy: { sortOrder: "asc" } })).map((g) => g.items.map((p) => p.id));
    expect(await shop()).toEqual([[c, b, a], [s2, s1]]);
    expect(await saveMenuOrder([b, c, a, s2, s1])).toEqual({ ok: true });
    expect(await shop()).toEqual([[b, c, a], [s2, s1]]);
    const s3 = await make("s3", "Saias", 0, 5);
    expect((await shop())[1]).toEqual([s3, s2, s1]);
  });
});

describe("kit em que o cliente monta cada um", () => {
  const kit = (over: Record<string, unknown>) => piece(null, { name: "Kit 2 camisetas", build: { units: 2, name: "Camiseta" }, options: [size(false, "p", "m")], ...over });
  it("esgotou: repõe com um número só, e a grade continua recusada", async () => {
    const id = await kit({ stock: 0, available: false });
    expect(await restockPiece(id, { variants: [v("p", 2), v("m", 2)], before: [] })).toMatchObject({ ok: false });
    expect(await restockPiece(id, { stock: 5, before: 0 })).toEqual({ ok: true, stock: 5, variants: [] });
    expect(await row(id)).toMatchObject({ stock: 5, available: true });
    expect(await sellPiece(id, null)).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ stock: 4 });
  });
});
