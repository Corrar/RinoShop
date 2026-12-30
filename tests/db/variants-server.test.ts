/** Quantidade por tamanho e cor no banco: baixa, devolução, grade e balcão, também ao mesmo tempo. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const pages: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void pages.push(p) }));
const alerted: string[][] = [];
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void alerted.push(ids) }));

const { VariantError, giveBackVariants, loadVariants, sellAtCounter, setVariants, takeVariants, undoCounterSale } = await import("@/lib/variants-server");
const { variantKeyOf } = await import("@/lib/variants");

const TAG = `roupacore-${randomUUID().slice(0, 8)}`;
const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const size = (...ids: string[]) => ({ id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ids.map(choice) });
const color = { id: "cor", name: "Cor", min: 1, max: 1, axis: "color", choices: [choice("az"), choice("pr")] };
const k = (s: string, c = "") => ({ s, c });
const v = (s: string, q: number, c = "") => ({ s, c, q });

let userId = "";
let loja: { id: string; slug: string };
let outra: { id: string; slug: string };

beforeAll(async () => {
  const cat = await db.category.upsert({ where: { slug: "moda" }, update: {}, create: { slug: "moda", name: "Moda" }, select: { id: true } });
  userId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = (n: number) => db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: userId, categoryId: cat.id, name: "Boutique da Praça", status: "ACTIVE" }, select: { id: true, slug: true } });
  [loja, outra] = [await make(1), await make(2)];
});
beforeEach(() => {
  pages.length = 0;
  alerted.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: userId } });
  await db.user.deleteMany({ where: { id: userId } });
});

async function piece(grid: ReturnType<typeof v>[] | null, over: { options?: object[]; stock?: number | null; available?: boolean } = {}) {
  const p = await db.product.create({
    data: { storeId: loja.id, name: "Vestido", price: 9900, options: (over.options ?? [size("p", "m", "g")]) as never, stock: over.stock ?? null, available: over.available ?? true },
    select: { id: true },
  });
  if (grid) await db.$transaction((tx) => setVariants(tx, p.id, grid));
  return p.id;
}
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id }, select: { stock: true, available: true } });
const grid = async (id: string) => Object.fromEntries(((await loadVariants([id])).get(id) ?? []).map((x) => [x.s + (x.c && `/${x.c}`), x.q]));
const take = (lines: { id: string; key: { s: string; c: string } | null; qty?: number }[], store = loja.id) =>
  db.$transaction((tx) => takeVariants(tx, store, lines.map((l) => ({ productId: l.id, name: "Vestido", qty: l.qty ?? 1, key: l.key }))));
/** a soma nunca diverge */
async function same(id: string) {
  const [p, g] = [await row(id), await grid(id)];
  expect(p.stock).toBe(Object.values(g).reduce((n, q) => n + q, 0));
}

describe("setVariants", () => {
  it("grava a grade inteira e a soma; combinação que não veio fica com 0", async () => {
    const id = await piece([v("p", 1, "az"), v("m", 2, "pr"), v("inventado", 9, "az")], { options: [size("p", "m"), color] });
    expect(await grid(id)).toEqual({ "p/az": 1, "p/pr": 0, "m/az": 0, "m/pr": 2 });
    expect(await row(id)).toEqual({ stock: 3, available: true });
  });
  it("tudo zerado sai de venda e volta quando repõe; o que a loja escondeu continua escondido", async () => {
    const id = await piece([v("p", 0)]);
    expect(await row(id)).toEqual({ stock: 0, available: false });
    await db.$transaction((tx) => setVariants(tx, id, [v("p", 1)]));
    expect(await row(id)).toEqual({ stock: 1, available: true });
    await db.product.update({ where: { id }, data: { available: false } });
    await db.$transaction((tx) => setVariants(tx, id, [v("p", 4)]));
    expect(await row(id)).toEqual({ stock: 4, available: false });
    await db.$transaction((tx) => setVariants(tx, id, [v("p", 4)], { available: true }));
    expect((await row(id)).available).toBe(true);
  });
  it("apagar um tamanho apaga a quantidade dele e refaz a soma; renomear não mexe", async () => {
    const id = await piece([v("p", 1), v("m", 2), v("g", 3)]);
    const options = size("p", "g");
    options.choices[0].name = "Pequeno";
    await db.product.update({ where: { id }, data: { options: [options] } });
    expect(await db.$transaction((tx) => setVariants(tx, id, "keep"))).toBe(4);
    expect(await grid(id)).toEqual({ p: 1, g: 3 });
    expect((await row(id)).stock).toBe(4);
  });
  it("tela aberta enquanto vendeu: o que a pessoa não mudou fica como está no banco", async () => {
    const id = await piece([v("p", 2), v("m", 1)]);
    const before = (await loadVariants([id])).get(id)!;
    await take([{ id, key: k("p") }]);
    await db.$transaction((tx) => setVariants(tx, id, [v("p", 2), v("m", 5)], { before }));
    expect(await grid(id)).toEqual({ p: 1, m: 5, g: 0 });
    await same(id);
  });
  it("deixar de usar tamanhos apaga a grade e não mexe no estoque; peça sem grade continua sem", async () => {
    const id = await piece([v("p", 2)]);
    expect(await db.$transaction((tx) => setVariants(tx, id, null))).toBeNull();
    expect([await grid(id), await row(id)]).toEqual([{}, { stock: 2, available: true }]);
    expect(await db.$transaction((tx) => setVariants(tx, id, "keep"))).toBeNull();
    expect(await row(id)).toEqual({ stock: 2, available: true });
  });
});

describe("takeVariants e giveBackVariants", () => {
  it("baixa só o tamanho pedido, junta linhas iguais e diz quais peças já tratou", async () => {
    const [id, plain] = [await piece([v("p", 1), v("m", 3)]), await piece(null, { stock: 5 })];
    const taken = await take([{ id, key: k("m") }, { id, key: k("m") }, { id, key: k("p") }, { id: plain, key: null }]);
    expect([...taken]).toEqual([id]);
    expect(await grid(id)).toEqual({ p: 0, m: 1, g: 0 });
    expect(await row(id)).toEqual({ stock: 1, available: true });
    expect((await row(plain)).stock).toBe(5);
  });
  it("com 1 P, 1 M e 1 G ninguém leva três P, e nada fica pela metade", async () => {
    const id = await piece([v("p", 1), v("m", 1), v("g", 1)]);
    await expect(take([{ id, key: k("m") }, { id, key: k("p"), qty: 3 }])).rejects.toThrow("Só resta 1 unidade de Vestido (P). Ajuste a quantidade na sacola.");
    expect(await grid(id)).toEqual({ p: 1, m: 1, g: 1 });
    await take([{ id, key: k("p") }]);
    await expect(take([{ id, key: k("p") }])).rejects.toThrow(VariantError);
    await expect(take([{ id, key: k("p") }])).rejects.toThrow("Vestido (P) acabou de esgotar.");
  });
  it("sem tamanho, com tamanho que não existe ou de outra loja não baixa", async () => {
    const id = await piece([v("p", 1)]);
    await expect(take([{ id, key: null }])).rejects.toThrow(VariantError);
    await expect(take([{ id, key: k("xx") }])).rejects.toThrow(VariantError);
    expect((await take([{ id, key: k("p") }], outra.id)).size).toBe(0);
    expect(await grid(id)).toEqual({ p: 1, m: 0, g: 0 });
  });
  it("a última unidade tira de venda; cancelar devolve o mesmo tamanho e volta à venda", async () => {
    const id = await piece([v("m", 1)]);
    await take([{ id, key: k("m") }]);
    expect(await row(id)).toEqual({ stock: 0, available: false });
    expect(await db.$transaction((tx) => giveBackVariants(tx, [{ productId: id, qty: 1, key: k("m") }]))).toEqual([id]);
    expect([await grid(id), await row(id)]).toEqual([{ p: 0, m: 1, g: 0 }, { stock: 1, available: true }]);
  });
  it("devolver um tamanho que a loja apagou não inventa unidade", async () => {
    const id = await piece([v("p", 1)]);
    expect(await db.$transaction((tx) => giveBackVariants(tx, [{ productId: id, qty: 1, key: k("apagado") }, { productId: "nao-existe", qty: 1, key: k("p") }]))).toEqual([]);
    expect(await row(id)).toEqual({ stock: 1, available: true });
  });
});

describe("ao mesmo tempo", () => {
  it("pedido e cancelamento não entram no que girou: saem dos pedidos", async () => {
    const id = await piece([v("p", 2)]);
    await take([{ id, key: k("p") }]);
    await db.$transaction((tx) => giveBackVariants(tx, [{ productId: id, qty: 1, key: k("p") }]));
    expect(await db.pieceMove.count({ where: { productId: id } })).toBe(0);
  });
  it("dez pedidos pela última unidade: um leva", async () => {
    const id = await piece([v("p", 1), v("m", 9)]);
    const done = await Promise.allSettled(Array.from({ length: 10 }, () => take([{ id, key: k("p") }])));
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(done.every((d) => d.status === "fulfilled" || d.reason instanceof VariantError)).toBe(true);
    expect(await grid(id)).toEqual({ p: 0, m: 9, g: 0 });
    await same(id);
  });
  it("tamanhos diferentes no mesmo instante: o segundo espera o primeiro, e a soma vê os dois", async () => {
    const id = await piece([v("p", 1), v("m", 1), v("g", 1)]);
    const slow = db.$transaction(async (tx) => {
      await takeVariants(tx, loja.id, [{ productId: id, name: "Vestido", qty: 1, key: k("p") }]);
      await new Promise((r) => setTimeout(r, 250));
    });
    await new Promise((r) => setTimeout(r, 80));
    await Promise.all([slow, sellAtCounter(loja, id, k("m"))]);
    expect(await grid(id)).toEqual({ p: 0, m: 0, g: 1 });
    expect((await row(id)).stock).toBe(1);
  });
  it("sacolas [A, B] e [B, A] não travam uma à outra", async () => {
    const [a, b] = [await piece([v("p", 20)]), await piece([v("p", 20)])];
    const line = (id: string) => ({ id, key: k("p") });
    await Promise.all(Array.from({ length: 12 }, (_, i) => take(i % 2 ? [line(a), line(b)] : [line(b), line(a)])));
    expect([await grid(a), await grid(b)]).toEqual([{ p: 8, m: 0, g: 0 }, { p: 8, m: 0, g: 0 }]);
    await same(a);
  });
  it("baixa, devolução, reposição e balcão juntos: a soma continua certa", async () => {
    const id = await piece([v("p", 10), v("m", 10)]);
    await Promise.all(
      Array.from({ length: 6 }, (_, i) => [
        take([{ id, key: k("p") }]),
        db.$transaction((tx) => giveBackVariants(tx, [{ productId: id, qty: 1, key: k("m") }])),
        sellAtCounter(loja, id, k("m")),
        ...(i % 3 ? [] : [db.$transaction((tx) => setVariants(tx, id, [v("p", 10), v("m", 10), v("g", i)], { before: [v("p", 10), v("m", 10), v("g", 0)] }))]),
      ]).flat(),
    );
    expect(await grid(id)).toMatchObject({ p: 4, m: 10 });
    await same(id);
  });
});

describe("balcão", () => {
  it("vende, atualiza as telas e desfaz uma vez só", async () => {
    const id = await piece([v("p", 1)]);
    const sold = await sellAtCounter(loja, id, k("p"));
    if (!sold.ok) throw new Error(sold.message);
    expect(sold).toMatchObject({ left: 0, stock: 0 });
    expect(await row(id)).toEqual({ stock: 0, available: false });
    expect(pages).toEqual(["/painel/produtos", "/painel", `/loja/${loja.slug}`, `/equipe/${loja.slug}/produtos`]);
    expect(alerted).toEqual([]);
    const twice = await Promise.all([undoCounterSale(loja, id, k("p"), sold.sale), undoCounterSale(loja, id, k("p"), sold.sale)]);
    expect(twice.every((r) => r.ok)).toBe(true);
    expect([await grid(id), await row(id)]).toEqual([{ p: 1, m: 0, g: 0 }, { stock: 1, available: true }]);
    expect(alerted).toEqual([[id]]);
  });
  it("outro levou antes: diz e devolve a peça como está agora", async () => {
    const id = await piece([v("p", 1), v("m", 2)]);
    await take([{ id, key: k("p") }]);
    const r = await sellAtCounter(loja, id, k("p"));
    expect(r).toMatchObject({ ok: false, code: "GONE", message: "Vestido (P) acabou: outro pedido levou antes.", stock: 2 });
    expect(!r.ok && r.variants).toContainEqual(v("m", 2));
    expect(pages).toHaveLength(4);
    expect(await sellAtCounter(loja, id, k("m"), 3)).toMatchObject({ ok: false, code: "GONE", message: "Só restam 2 unidades de Vestido (M)." });
  });
  it("tamanho único usa só o estoque da peça", async () => {
    const id = await piece(null, { options: [], stock: 2 });
    const r = await sellAtCounter(loja, id, null, 2);
    expect(r).toMatchObject({ ok: true, left: 0, stock: 0, variants: [] });
    expect(await row(id)).toEqual({ stock: 0, available: false });
    expect(await sellAtCounter(loja, id, null)).toMatchObject({ code: "GONE" });
    // a recusada não entra no que girou, e o recibo aponta para a linha da venda
    expect(await db.pieceMove.findMany({ where: { productId: id }, select: { id: true, qty: true } })).toEqual([{ id: r.ok && r.sale.split(".")[0], qty: 2 }]);
    expect(await undoCounterSale(loja, id, null, r.ok ? r.sale : "", 2)).toMatchObject({ ok: true, stock: 2 });
    expect(await row(id)).toEqual({ stock: 2, available: true });
  });
  it("recusa sem mexer em nada: outra loja, sem tamanho, sem quantidade informada, número estranho", async () => {
    const [id, free] = [await piece([v("p", 1)]), await piece(null)];
    expect(await sellAtCounter(outra, id, k("p"))).toMatchObject({ code: "NOT_FOUND" });
    expect(await sellAtCounter(loja, id, null)).toMatchObject({ code: "CHOOSE" });
    expect(await sellAtCounter(loja, free, null)).toMatchObject({ code: "NO_QTY" });
    for (const q of [0, -1, 1.5, 1000]) expect(await sellAtCounter(loja, id, k("p"), q)).toMatchObject({ code: "INVALID" });
    expect(await undoCounterSale(loja, id, k("p"), "x")).toMatchObject({ code: "INVALID" });
    expect(await grid(id)).toEqual({ p: 1, m: 0, g: 0 });
  });
  it("só desfaz a venda que existiu: a mesma peça, o mesmo tamanho e a mesma quantidade", async () => {
    const [id, other] = [await piece([v("p", 3), v("m", 1)]), await piece([v("p", 1)])];
    const sold = await sellAtCounter(loja, id, k("p"));
    if (!sold.ok) throw new Error(sold.message);
    const made = randomUUID();
    const forged = [undoCounterSale(loja, id, k("p"), made), undoCounterSale(loja, id, k("m"), sold.sale), undoCounterSale(loja, id, k("p"), sold.sale, 5), undoCounterSale(loja, other, k("p"), sold.sale), undoCounterSale(loja, id, k("p"), sold.sale.replace(/^[^.]+/, made))];
    for (const r of await Promise.all(forged)) expect(r).toMatchObject({ ok: false, code: "INVALID" });
    expect([await grid(id), await grid(other)]).toEqual([{ p: 2, m: 1, g: 0 }, { p: 1, m: 0, g: 0 }]);
    // uma hora depois, não vale mais
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61 * 60_000 });
    expect(await undoCounterSale(loja, id, k("p"), sold.sale)).toMatchObject({ code: "INVALID" });
    vi.useRealTimers();
    expect(await undoCounterSale(loja, id, k("p"), sold.sale)).toMatchObject({ ok: true, stock: 4 });
  });
});

it("a variação sai das escolhas do pedido, com a cor", async () => {
  const options = [size("p", "m"), color];
  const id = await piece([v("p", 1, "az")], { options });
  await take([{ id, key: variantKeyOf(options, ["p", "az"]) }]);
  expect(await grid(id)).toMatchObject({ "p/az": 0 });
  await db.product.delete({ where: { id } });
  expect(await db.productVariant.count({ where: { productId: id } })).toBe(0);
});
