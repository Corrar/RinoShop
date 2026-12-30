/** Ajudante das peças: as mudanças que a pessoa confirma, o "Baixar o preço" e o "Desfazer" assinado. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Move } from "@/lib/piece-agent/types";

vi.stubEnv("AUTH_SECRET", "segredo-do-teste");
const pages: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void pages.push(p) }));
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

let dealt: (p: { id: string; section: string }) => boolean = () => false;
vi.mock("@/lib/piece-agent/deals", () => ({ dealtPieces: async () => (p: { id: string; section: string }) => dealt(p) }));

const { applyMoves, cutPrices, undoMoves } = await import("@/app/painel/produtos/agent-actions");
const { applyCuts, undoCuts } = await import("@/lib/piece-agent/moves-server");
const { loadVariants, sellAtCounter, setVariants } = await import("@/lib/variants-server");

const TAG = `ajudante-${randomUUID().slice(0, 8)}`;
const choice = (id: string, price = 0) => ({ id, name: id.toUpperCase(), price });
const size = (...choices: object[]) => ({ id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices });
const v = (s: string, q: number) => ({ s, c: "", q });
const k = (s: string) => ({ s, c: "" });
const agent = async () => (await db.store.findUniqueOrThrow({ where: { id: loja.id }, select: { pieceAgent: true } })).pieceAgent as { kept?: string[]; auto?: object } | null;
const users: string[] = [];
const cats: Record<string, string> = {};
let loja: { id: string; slug: string };
const shop = () => ({ ...loja, category: { slug: "moda" } });

beforeAll(async () => {
  for (const slug of ["moda", "presentes"]) cats[slug] = (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } })).id;
  for (const n of [1, 2]) {
    const u = await db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    users.push(u.id);
    const s = await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: u.id, categoryId: cats.moda, name: "Boutique da Praça", status: "ACTIVE" }, select: { id: true, slug: true } });
    if (n === 1) loja = s;
  }
});
beforeEach(() => {
  session.userId = users[0];
  pages.length = alerted.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
});

async function piece(grid: ReturnType<typeof v>[] | null, over: Record<string, unknown> = {}) {
  const p = await db.product.create({ data: { storeId: loja.id, name: "Vestido", price: 9_990, options: grid ? [size(choice("p"), choice("m"))] : [], ...over } as never, select: { id: true } });
  if (grid) await db.$transaction((tx) => setVariants(tx, p.id, grid));
  return p.id;
}
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id }, select: { price: true, promoPrice: true, stock: true, available: true } });
const grid = async (id: string) => Object.fromEntries(((await loadVariants([id])).get(id) ?? []).map((x) => [x.s, x.q]));
const spun = async (productId: string) => (await db.pieceMove.findMany({ where: { productId }, orderBy: { createdAt: "asc" } })).map((m) => `${m.kind} ${m.sizeId}${m.qty}`);

describe("vender e repor", () => {
  it("baixa e soma no tamanho certo, guarda o que girou, e o Desfazer volta tudo", async () => {
    const [a, b] = [await piece([v("p", 3), v("m", 1)]), await piece(null, { stock: 0, available: false })];
    const r = await applyMoves([{ do: "sell", id: a, key: k("p"), qty: 2 }, { do: "add", id: b, key: null, qty: 4 }]);
    expect(r).toMatchObject({ ok: true, failed: [], undo: expect.any(String) });
    expect(r.done).toEqual([{ id: a, stock: 2, available: true, variants: expect.arrayContaining([v("p", 1), v("m", 1)]) }, { id: b, stock: 4, available: true, variants: [] }]);
    expect([await spun(a), await spun(b)]).toEqual([["COUNTER p2"], ["RESTOCK 4"]]);
    expect(pages).toHaveLength(4);
    // a esgotada voltou à venda: quem esperava é avisado
    expect(alerted).toEqual([[b]]);

    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, failed: [], undo: null, done: [{ id: a, stock: 4 }, { id: b, stock: 0, available: false }] });
    expect([await grid(a), await row(b), await spun(a), await spun(b)]).toMatchObject([{ p: 3, m: 1 }, { stock: 0, available: false }, [], []]);
  });
  it("duas pedidas e só uma tem: não vende nenhuma, e a outra mudança segue", async () => {
    const [a, b] = [await piece([v("p", 1), v("m", 0)]), await piece(null, { stock: 5 })];
    const r = await applyMoves([{ do: "sell", id: a, key: k("p"), qty: 2 }, { do: "sell", id: b, key: null, qty: 1 }]);
    expect(r).toMatchObject({ ok: true, failed: [{ index: 0, message: "Só resta 1 unidade de Vestido (P)." }], done: [{ id: b, stock: 4 }] });
    expect([await grid(a), await spun(a)]).toEqual([{ p: 1, m: 0 }, []]);
  });
  it("duas vendas da última no mesmo instante: uma leva", async () => {
    const id = await piece([v("p", 1), v("m", 0)]);
    const sell: Move[] = [{ do: "sell", id, key: k("p"), qty: 1 }];
    const both = await Promise.all([applyMoves(sell), applyMoves(sell)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ message: "Vestido (P) acabou: outro pedido levou antes.", done: [], undo: null });
    expect([await grid(id), await spun(id)]).toEqual([{ p: 0, m: 0 }, ["COUNTER p1"]]);
  });
  it("reposição desfeita depois de vender: tira o que ainda tem, sem ficar negativo", async () => {
    const id = await piece([v("p", 0), v("m", 1)]);
    const r = await applyMoves([{ do: "add", id, key: k("p"), qty: 3 }]);
    await sellAtCounter(loja, id, k("p"), 2);
    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, failed: [] });
    expect([await grid(id), (await row(id)).stock, await spun(id)]).toEqual([{ p: 0, m: 1 }, 1, ["COUNTER p2"]]);
  });
  it("sem quantidade, sob encomenda ou acima do limite: diz por quê", async () => {
    const [none, order, full] = [await piece(null), await piece(null, { leadTimeDays: 5, stock: 3 }), await piece([v("p", 990), v("m", 0)])];
    const r = await applyMoves([{ do: "add", id: none, key: null, qty: 1 }, { do: "add", id: order, key: null, qty: 1 }, { do: "add", id: full, key: k("p"), qty: 20 }, { do: "sell", id: full, key: null, qty: 1 }]);
    expect(r.ok).toBe(false);
    expect(r.failed.map((f) => f.message)).toEqual([expect.stringMatching(/ainda não tem quantidade/), expect.stringMatching(/não conta quantidade/), expect.stringMatching(/limite de 999/), "Escolha o tamanho."]);
  });
});

describe("preço, promoção e mostrar", () => {
  it("muda o preço; a promoção que não cabe mais sai, e o Desfazer traz as duas de volta", async () => {
    const [a, b] = [await piece(null, { promoPrice: 7_990 }), await piece(null, { promoPrice: 5_000 })];
    const r = await applyMoves([{ do: "price", id: a, price: 7_990 }, { do: "price", id: b, price: 8_000 }]);
    expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/promoção saiu/) });
    expect([await row(a), await row(b)]).toMatchObject([{ price: 7_990, promoPrice: null }, { price: 8_000, promoPrice: 5_000 }]);
    await undoMoves(r.undo!);
    expect([await row(a), await row(b)]).toMatchObject([{ price: 9_990, promoPrice: 7_990 }, { price: 9_990, promoPrice: 5_000 }]);
  });
  it("jeito de cobrar que não é um preço só: manda abrir a peça", async () => {
    const odd = [{ priceType: "FROM" }, { priceType: "QUOTE" }, { measure: { unit: "m", min: 1, step: 1 } }, { options: [size(choice("p"), choice("gg", 1_000))] }, { comboItems: [{ productId: "x", qty: 2 }] }];
    const ids = await Promise.all(odd.map((o) => piece(null, o)));
    const r = await applyMoves([...ids.map((id): Move => ({ do: "price", id, price: 5_000 })), ...ids.map((id): Move => ({ do: "promo", id, promo: 5_000 }))]);
    expect(r).toMatchObject({ ok: false, undo: null });
    expect(r.failed).toHaveLength(10);
    for (const f of r.failed) expect(f.message).toMatch(/Abra a peça/);
    expect((await cutPrices(ids, 10)).failed).toHaveLength(5);
  });
  it("promoção: menor que o preço, tira e volta", async () => {
    const id = await piece(null);
    expect(await applyMoves([{ do: "promo", id, promo: 9_990 }])).toMatchObject({ ok: false, message: expect.stringMatching(/menor que o preço/) });
    expect(await applyMoves([{ do: "promo", id, promo: 7_990 }])).toMatchObject({ ok: true });
    const off = await applyMoves([{ do: "promo", id, promo: null }]);
    expect((await row(id)).promoPrice).toBeNull();
    await undoMoves(off.undo!);
    expect((await row(id)).promoPrice).toBe(7_990);
  });
  it("tira da loja e põe de volta; esgotada não volta sem quantidade; o que já estava assim não gera recibo", async () => {
    const [a, b] = [await piece(null, { stock: 2 }), await piece(null, { stock: 0, available: false })];
    const r = await applyMoves([{ do: "show", id: a, on: false }, { do: "show", id: b, on: true }]);
    expect(r).toMatchObject({ ok: true, done: [{ id: a, available: false }], failed: [{ index: 1, message: "Ponha a quantidade antes." }] });
    expect(await applyMoves([{ do: "show", id: a, on: false }])).toMatchObject({ ok: true, undo: null });
    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, done: [{ id: a, available: true }] });
    expect(alerted).toEqual([[a]]);
  });
});

describe("Desfazer", () => {
  it("vale uma vez, mesmo com dois toques juntos", async () => {
    const id = await piece([v("p", 5), v("m", 0)]);
    const r = await applyMoves([{ do: "sell", id, key: k("p"), qty: 1 }]);
    const twice = await Promise.all([undoMoves(r.undo!), undoMoves(r.undo!)]);
    expect(twice.every((x) => x.ok)).toBe(true);
    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, done: [{ id, stock: 5 }] });
    expect(await grid(id)).toEqual({ p: 5, m: 0 });
  });
  it("o que a pessoa mudou depois fica como está", async () => {
    const [a, b, c] = [await piece(null), await piece(null), await piece(null)];
    const r = await applyMoves([{ do: "price", id: a, price: 8_000 }, { do: "promo", id: b, promo: 5_000 }, { do: "price", id: c, price: 8_000 }]);
    await db.product.update({ where: { id: a }, data: { price: 7_000 } });
    await db.product.update({ where: { id: b }, data: { promoPrice: 4_000 } });
    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, done: [{ id: c }], failed: [{ index: 0, message: expect.stringMatching(/mudou depois/) }, { index: 1 }] });
    expect([await row(a), await row(b), await row(c)]).toMatchObject([{ price: 7_000 }, { promoPrice: 4_000 }, { price: 9_990 }]);
  });
  it("recibo mexido, de outra loja, vencido ou lixo não faz nada", async () => {
    const id = await piece([v("p", 5), v("m", 0)]);
    const { undo } = await applyMoves([{ do: "sell", id, key: k("p"), qty: 1 }]);
    const [body, sign] = undo!.split(".");
    const paper = JSON.parse(Buffer.from(body, "base64url").toString());
    paper.changes[0].qty = 90;
    const forged = Buffer.from(JSON.stringify(paper)).toString("base64url");
    for (const bad of [`${forged}.${sign}`, `${body}.x`, `${undo}.x`, body, "", null, 3, {}, "x".repeat(30_000)]) expect(await undoMoves(bad as never)).toMatchObject({ ok: false, done: [] });
    session.userId = users[1];
    expect(await undoMoves(undo!)).toMatchObject({ ok: false });
    session.userId = users[0];
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61 * 60_000 });
    expect(await undoMoves(undo!)).toMatchObject({ ok: false, message: expect.stringMatching(/1 hora/) });
    vi.useRealTimers();
    expect(await grid(id)).toEqual({ p: 4, m: 0 });
    expect(await undoMoves(undo!)).toMatchObject({ ok: true });
  });
});

describe("a mesma confirmação duas vezes (a resposta se perdeu)", () => {
  it("não vende nem repõe de novo, e devolve o estado de agora com o recibo", async () => {
    const [a, b] = [await piece([v("p", 5), v("m", 0)]), await piece(null, { stock: 5 })];
    const moves: Move[] = [{ do: "sell", id: a, key: k("p"), qty: 2 }, { do: "sell", id: a, key: k("p"), qty: 2 }, { do: "add", id: b, key: null, qty: 30 }, { do: "price", id: b, price: 8_000 }];
    const key = randomUUID();
    await applyMoves(moves, key);
    const again = await applyMoves(moves, key);
    expect(again).toMatchObject({ ok: true, failed: [], undo: expect.any(String), done: [{ id: a, stock: 1 }, { id: b, stock: 35 }] });
    expect([await spun(a), await spun(b)]).toEqual([["COUNTER p2", "COUNTER p2"], ["RESTOCK 30"]]);
    expect(await undoMoves(again.undo!)).toMatchObject({ ok: true, failed: [] });
    expect([await grid(a), (await row(b)).stock]).toEqual([{ p: 5, m: 0 }, 5]);
  });
  it("duas chegando juntas: uma aplica, e a última unidade não vira erro", async () => {
    const id = await piece([v("p", 1), v("m", 0)]);
    const key = randomUUID();
    const sell: Move[] = [{ do: "sell", id, key: k("p"), qty: 1 }];
    const both = await Promise.all([applyMoves(sell, key), applyMoves(sell, key)]);
    expect(both.every((r) => r.ok && r.undo)).toBe(true);
    expect([await grid(id), await spun(id)]).toEqual([{ p: 0, m: 0 }, ["COUNTER p1"]]);
  });
  it("o que sobrou do cartão segue com a mesma chave; outra quantidade do que já foi é recusada", async () => {
    const [a, b] = [await piece(null, { stock: 5 }), await piece(null, { stock: 1 })];
    const key = randomUUID();
    await applyMoves([{ do: "sell", id: a, key: null, qty: 1 }, { do: "sell", id: b, key: null, qty: 2 }], key);
    expect(await applyMoves([{ do: "sell", id: b, key: null, qty: 1 }], key)).toMatchObject({ ok: true, done: [{ id: b, stock: 0 }] });
    expect(await applyMoves([{ do: "sell", id: a, key: null, qty: 3 }], key)).toMatchObject({ ok: false, message: expect.stringMatching(/já foi salva/) });
    expect((await row(a)).stock).toBe(4);
  });
  it("outra chave é outra venda; a mesma em outra loja não se mistura; chave estranha não passa", async () => {
    const id = await piece(null, { stock: 5 });
    const sell: Move[] = [{ do: "sell", id, key: null, qty: 1 }];
    const key = randomUUID();
    await applyMoves(sell, key);
    await applyMoves(sell, randomUUID());
    expect((await row(id)).stock).toBe(3);
    session.userId = users[1];
    expect(await applyMoves(sell, key)).toMatchObject({ ok: false, done: [] });
    session.userId = users[0];
    for (const bad of ["", "x", 3, {}, `${key}x`, "x".repeat(5_000)]) expect(await applyMoves(sell, bad as never)).toMatchObject({ ok: false, message: expect.stringMatching(/ler o pedido/) });
    expect((await row(id)).stock).toBe(3);
  });
  it("pôr de volta à venda duas vezes: uma marca só, e o recibo continua valendo", async () => {
    const id = await piece(null, { stock: 2, available: false });
    const key = randomUUID();
    await applyMoves([{ do: "show", id, on: true }], key);
    const r = await applyMoves([{ do: "show", id, on: true }], key);
    expect(r).toMatchObject({ ok: true, undo: expect.any(String) });
    expect(await spun(id)).toEqual(["BACK 1"]);
    await undoMoves(r.undo!);
    expect([(await row(id)).available, await spun(id)]).toEqual([false, []]);
    // a pessoa guardou de novo por outro caminho: a repetição atrasada não religa
    await applyMoves([{ do: "show", id, on: true }], key);
    await db.product.update({ where: { id }, data: { available: false } });
    expect(await applyMoves([{ do: "show", id, on: true }], key)).toMatchObject({ ok: true, undo: null });
    expect((await row(id)).available).toBe(false);
  });
});

describe("a peça que estava fora da loja", () => {
  it("desfazer a venda da última não põe à venda nem avisa ninguém, por tamanho e tamanho único", async () => {
    const ids = [await piece([v("p", 1), v("m", 0)], {}), await piece(null, { stock: 1 })];
    await db.product.updateMany({ where: { id: { in: ids } }, data: { available: false } });
    const moves: Move[] = [{ do: "sell", id: ids[0], key: k("p"), qty: 1 }, { do: "sell", id: ids[1], key: null, qty: 1 }];
    const key = randomUUID();
    await applyMoves(moves, key);
    // o recibo da repetição também sabe
    const r = await applyMoves(moves, key);
    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, failed: [], done: [{ stock: 1, available: false }, { stock: 1, available: false }] });
    expect(alerted).toEqual([]);
  });
  it("voltar à venda guarda a data; desfazer o \"tira da loja\" não conta como volta", async () => {
    const id = await piece(null, { stock: 2 });
    const off = await applyMoves([{ do: "show", id, on: false }]);
    await undoMoves(off.undo!);
    expect(await spun(id)).toEqual([]);
    await applyMoves([{ do: "show", id, on: false }]);
    await applyMoves([{ do: "show", id, on: true }]);
    expect(await spun(id)).toEqual(["BACK 1"]);
  });
});

describe("quem não pode e o que não dá para ler", () => {
  it("dona de outra loja e loja de outro ramo", async () => {
    const id = await piece([v("p", 1), v("m", 1)]);
    const all: Move[] = [{ do: "sell", id, key: k("p"), qty: 1 }, { do: "add", id, key: k("p"), qty: 1 }, { do: "price", id, price: 100 }, { do: "promo", id, promo: 100 }, { do: "show", id, on: false }];
    session.userId = users[1];
    const r = await applyMoves(all);
    expect(r).toMatchObject({ ok: false, done: [], undo: null });
    expect(new Set(r.failed.map((f) => f.message))).toEqual(new Set(["Peça não encontrada. Atualize a página."]));
    expect(await cutPrices([id], 10)).toMatchObject({ ok: false, undo: null });
    session.userId = users[0];
    await db.store.update({ where: { id: loja.id }, data: { categoryId: cats.presentes } });
    expect(await applyMoves(all)).toMatchObject({ ok: false, message: expect.stringMatching(/roupa/) });
    expect(await cutPrices([id], 10)).toMatchObject({ ok: false, message: expect.stringMatching(/roupa/) });
    await db.store.update({ where: { id: loja.id }, data: { categoryId: cats.moda } });
    expect([await grid(id), await row(id)]).toEqual([{ p: 1, m: 1 }, { price: 9_990, promoPrice: null, stock: 2, available: true }]);
  });
  it("valor estranho não grava, e a mudança boa ao lado segue", async () => {
    const id = await piece([v("p", 5), v("m", 5)]);
    const bad = [
      null, 3, {}, { do: "apagar", id }, { do: "sell", id, key: k("p"), qty: 0 }, { do: "sell", id, key: k("p"), qty: 100 }, { do: "add", id, key: k("p"), qty: 1.5 },
      { do: "sell", id, key: { s: 1 }, qty: 1 }, { do: "sell", id, qty: 1 }, { do: "price", id, price: -5 },
    ];
    const r = await applyMoves([...bad, { do: "sell", id, key: k("m"), qty: 1 }] as never);
    expect(r.failed.map((f) => f.index)).toEqual(bad.map((_, i) => i));
    expect(await grid(id)).toEqual({ p: 5, m: 4 });
    const more = [{ do: "price", id, price: "10" }, { do: "price", id, price: 1e12 }, { do: "promo", id }, { do: "show", id, on: 1 }, { do: "price", id: { not: "" }, price: 100 }];
    expect((await applyMoves(more as never)).failed).toHaveLength(5);
    for (const x of [null, "x", [], Array(13).fill({ do: "show", id, on: false })]) expect(await applyMoves(x as never)).toMatchObject({ ok: false, failed: [] });
    for (const [ids, pct] of [[[id], 15], [[id], "10"], ["x", 10], [[], 10], [[3], 10], [Array(61).fill(id), 10]]) expect(await cutPrices(ids as never, pct as never)).toMatchObject({ ok: false });
    expect(await row(id)).toMatchObject({ price: 9_990, promoPrice: null, available: true });
  });
});

describe("Baixar o preço", () => {
  it("60 peças de uma vez, com um recibo que desfaz todas", async () => {
    const data = Array.from({ length: 60 }, (_, i) => ({ id: randomUUID(), storeId: loja.id, name: `Saia ${i}`, price: 10_000 + i * 100 }));
    await db.product.createMany({ data });
    const ids = data.map((d) => d.id);
    const r = await cutPrices(ids, 20);
    expect(r).toMatchObject({ ok: true, failed: [] });
    expect(r.done).toHaveLength(60);
    expect(await row(ids[0])).toMatchObject({ price: 10_000, promoPrice: 7_990 });
    expect(pages).toHaveLength(4);
    expect(r.undo!.length).toBeLessThan(12_000);
    expect(await undoMoves(r.undo!)).toMatchObject({ ok: true, failed: [] });
    expect(await db.product.count({ where: { id: { in: ids }, promoPrice: { not: null } } })).toBe(0);
  });
  it("na tela, a que já tem promoção só baixa se o preço novo for menor; barata demais é recusada", async () => {
    const [a, b, c] = [await piece(null, { promoPrice: 9_000 }), await piece(null, { promoPrice: 5_000 }), await piece(null, { price: 100 })];
    const r = await cutPrices([a, b, c], 30);
    expect(r).toMatchObject({ ok: true, done: [{ id: a }], failed: [{ index: 1, message: expect.stringMatching(/já está em promoção/) }, { index: 2, message: expect.stringMatching(/baixo demais/) }] });
    expect((await row(a)).promoPrice).toBe(6_990);
    await undoMoves(r.undo!);
    expect((await row(a)).promoPrice).toBe(9_000);
  });
  it("o automático não mexe mais nas que baixaram pela folha nem nas desmarcadas; só entram as da loja", async () => {
    await db.store.update({ where: { id: loja.id }, data: { pieceAgent: { auto: { on: true, pct: 30 }, last: null, kept: ["antiga"] } } });
    const [a, b, c] = [await piece(null), await piece(null), await piece(null, { promoPrice: 1_000 })];
    const alheia = await db.product.create({ data: { storeId: (await db.store.findFirstOrThrow({ where: { ownerId: users[1] } })).id, name: "Saia", price: 9_000 } });
    expect(await cutPrices([a, c], 20, [b, alheia.id, "inventada"])).toMatchObject({ ok: true, done: [{ id: a }] });
    expect(await agent()).toMatchObject({ auto: { on: true, pct: 30 }, kept: ["antiga", a, b] });
    for (const bad of ["x", [3], {}, Array(501).fill(a)]) expect(await cutPrices([b], 20, bad as never)).toMatchObject({ ok: false });
    expect((await row(b)).promoPrice).toBeNull();
  });
  it("a promoção que a pessoa pôs ou tirou pela frase também é escolha dela: o automático não põe outra", async () => {
    await db.store.update({ where: { id: loja.id }, data: { pieceAgent: { auto: { on: true, pct: 30 }, last: null, kept: ["antiga"] } } });
    const [a, b, c, d] = [await piece(null), await piece(null, { promoPrice: 5_000 }), await piece(null), await piece(null)];
    const r = await applyMoves([{ do: "promo", id: a, promo: 7_990 }, { do: "promo", id: b, promo: null }, { do: "price", id: c, price: 8_000 }, { do: "promo", id: d, promo: 99_990 }]);
    expect(r.failed).toMatchObject([{ index: 3 }]);
    await undoMoves(r.undo!);
    expect(await agent()).toMatchObject({ auto: { on: true, pct: 30 }, kept: ["antiga", a, b] });
  });
  it("o automático pula a peça da promoção do dia; na folha, quem decide é a pessoa", async () => {
    const [a, b, c] = [await piece(null), await piece(null, { section: "Saias" }), await piece(null)];
    dealt = (p) => p.id === a || p.section === "Saias";
    expect(await applyCuts(shop(), [a, b, c], 10)).toMatchObject({ items: [{ id: c }], failed: [{ index: 0, message: expect.stringMatching(/promoção do dia/) }, { index: 1 }] });
    expect((await cutPrices([a, b], 10)).done).toHaveLength(2);
    dealt = () => false;
  });
  it("automático: não mexe em quem tem promoção e só tira a que ele pôs", async () => {
    const [a, b, c] = [await piece(null), await piece(null, { promoPrice: 9_000 }), await piece(null)];
    const { items } = await applyCuts(shop(), [a, b, c], 10);
    expect(items).toEqual([{ id: a, promo: 8_990, was: null }, { id: c, promo: 8_990, was: null }]);
    await db.product.update({ where: { id: c }, data: { promoPrice: 6_000 } });
    expect(await undoCuts(loja, items)).toEqual([a]);
    expect([(await row(a)).promoPrice, (await row(b)).promoPrice, (await row(c)).promoPrice]).toEqual([null, 9_000, 6_000]);
  });
});

it("vender, repor pela folha, mudar preço e desfazer ao mesmo tempo não travam um ao outro", async () => {
  const { restockPiece } = await import("@/app/painel/produtos/piece-actions");
  const [a, b] = [await piece([v("p", 50), v("m", 50)]), await piece([v("p", 50), v("m", 50)])];
  const sold = await Promise.all([a, b].map((id) => applyMoves([{ do: "sell", id, key: k("p"), qty: 1 }])));
  const before = [v("p", 49), v("m", 50)];
  const all = await Promise.all([
    ...Array.from({ length: 6 }, (_, i) => applyMoves([{ do: "sell", id: i % 2 ? a : b, key: k("p"), qty: 1 }, { do: "sell", id: i % 2 ? b : a, key: k("p"), qty: 1 }])),
    ...[a, b].map((id) => restockPiece(id, { variants: [v("p", 49), v("m", 60)], before })),
    applyMoves([{ do: "price", id: b, price: 8_000 }, { do: "price", id: a, price: 8_000 }]),
    cutPrices([b, a], 10),
    ...sold.map((r) => undoMoves(r.undo!)),
  ]);
  expect(all.every((r) => r.ok)).toBe(true);
  for (const id of [a, b]) {
    expect(await grid(id)).toEqual({ p: 44, m: 60 });
    expect((await row(id)).stock).toBe(104);
  }
});
