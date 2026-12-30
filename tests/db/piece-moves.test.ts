/** O que fica guardado quando a quantidade da peça muda ou ela volta à venda, por cada caminho: a ficha e o interruptor. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
const alerted: string[][] = [];
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void alerted.push(ids) }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));

import { saveProduct, toggleProductAvailable } from "@/app/painel/produtos/actions";
import { setProductAvailable } from "@/lib/product-availability";
import { sellAtCounter, setVariants } from "@/lib/variants-server";

const TAG = `movepeca-${randomUUID().slice(0, 8)}`;
const J = JSON.stringify;
const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const size = (...ids: string[]) => ({ id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ids.map(choice) });
const v = (s: string, q: number) => ({ s, c: "", q });
let ownerId = "";
let fashion: Record<string, unknown> = {};
let other: Record<string, unknown> = {};
const shop = (s: Record<string, unknown>) => ({ id: s.id as string, slug: s.slug as string });

async function save(id: string, fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, x] of Object.entries({ id, name: "Vestido", description: "", price: "99,00", promoPrice: "", imageUrl: "", section: "Vestidos", tags: "", options: "[]", ...fields })) fd.set(k, x);
  try {
    return await saveProduct(null, fd);
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const, message: "" };
    throw e;
  }
}
const ON = { available: "on", availableBefore: "on" };
const piece = async (over: Record<string, unknown> = {}, grid: ReturnType<typeof v>[] | null = null, store = fashion) => {
  const p = await db.product.create({ data: { storeId: store.id as string, name: "Vestido", price: 9900, section: "Vestidos", ...(grid ? { options: [size("p", "m")] } : {}), ...over } as never });
  if (grid) await db.$transaction((tx) => setVariants(tx, p.id, grid));
  if (grid && over.available === false) await db.product.update({ where: { id: p.id }, data: { available: false } });
  return p.id;
};
const spun = async (productId: string) => (await db.pieceMove.findMany({ where: { productId }, orderBy: [{ sizeId: "asc" }, { kind: "asc" }] })).map((m) => `${m.kind} ${m.sizeId}${m.qty}`);
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id }, select: { stock: true, available: true } });

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Teste", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  const make = async (slug: string) => {
    const cat = await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } });
    return (await db.store.create({ data: { slug: `${TAG}-${slug}`, ownerId, categoryId: cat.id, name: "Boutique da Praça", offersServices: false }, include: { category: true } })) as unknown as Record<string, unknown>;
  };
  [fashion, other] = [await make("moda"), await make("presentes")];
});
beforeEach(() => {
  me = { store: fashion };
  alerted.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
});

describe("a ficha da peça", () => {
  it("tamanho único: a mais chegou, a menos foi a contagem; salvar sem mexer não guarda nada", async () => {
    const id = await piece({ stock: 0, available: false });
    expect(await save(id, { stock: "10", stockBefore: "0", available: "on" })).toMatchObject({ ok: true });
    expect([await row(id), await spun(id)]).toEqual([{ stock: 10, available: true }, ["RESTOCK 10"]]);
    await save(id, { stock: "10", stockBefore: "10", price: "89,00", ...ON });
    expect(await spun(id)).toEqual(["RESTOCK 10"]);
    await save(id, { stock: "4", stockBefore: "10", ...ON });
    expect(await spun(id)).toEqual(["ADJUST 6", "RESTOCK 10"]);
  });
  it("por tamanho: só a diferença de cada um, contada do que está no banco agora", async () => {
    const id = await piece({}, [v("p", 3), v("m", 5)]);
    const before = J([v("p", 3), v("m", 5)]);
    // vendeu um P com a ficha aberta
    await sellAtCounter(shop(fashion), id, { s: "p", c: "" });
    await db.pieceMove.deleteMany({ where: { productId: id } });
    await save(id, { options: J([size("p", "m", "g")]), variants: J([v("p", 3), v("m", 1), v("g", 2)]), variantsBefore: before, ...ON });
    expect((await row(id)).stock).toBe(5);
    expect(await spun(id)).toEqual(["RESTOCK g2", "ADJUST m4"]);
    // tirou o G: as duas dele saíram da conta
    await save(id, { options: J([size("p", "m")]), variants: J([v("p", 2), v("m", 1)]), variantsBefore: J([v("p", 2), v("m", 1), v("g", 2)]), ...ON });
    expect(await spun(id)).toEqual(["ADJUST g2", "RESTOCK g2", "ADJUST m4"]);
  });
  it("primeira contagem e peça nova não guardam nada", async () => {
    const [one, sizes] = [await piece(), await piece()];
    await save(one, { stock: "8", ...ON });
    await save(sizes, { options: J([size("p", "m")]), variants: J([v("p", 3), v("m", 5)]), variantsBefore: "[]", ...ON });
    expect([(await row(one)).stock, (await row(sizes)).stock]).toEqual([8, 8]);
    await save("", { name: "Saia nova", stock: "3", available: "on" });
    const made = await db.product.findFirstOrThrow({ where: { storeId: fashion.id as string, name: "Saia nova" } });
    expect([await spun(one), await spun(sizes), await spun(made.id)]).toEqual([[], [], []]);
  });
  it("passou a contar por tamanho com mais do que tinha: chegou", async () => {
    const id = await piece({ stock: 0, available: false });
    await save(id, { options: J([size("p", "m")]), variants: J([v("p", 3), v("m", 5)]), variantsBefore: "[]", available: "on" });
    expect([await row(id), await spun(id)]).toEqual([{ stock: 8, available: true }, ["RESTOCK 8"]]);
  });
  it("ligar \"À venda\" guarda a volta", async () => {
    const [one, sizes] = [await piece({ stock: 2, available: false }), await piece({ available: false }, [v("p", 1), v("m", 1)])];
    await save(one, { stock: "2", stockBefore: "2", available: "on" });
    await save(sizes, { options: J([size("p", "m")]), available: "on" });
    expect([await row(one), await row(sizes)]).toEqual([{ stock: 2, available: true }, { stock: 2, available: true }]);
    expect([await spun(one), await spun(sizes)]).toEqual([["BACK 1"], ["BACK 1"]]);
  });
  it("loja de outro ramo não guarda nada", async () => {
    me = { store: other };
    const id = await piece({ stock: 0, available: false }, null, other);
    await save(id, { stock: "10", stockBefore: "0", available: "on" });
    expect([await row(id), await spun(id)]).toEqual([{ stock: 10, available: true }, []]);
  });
});

describe("o interruptor da lista (e o da equipe)", () => {
  it("voltar guarda uma vez, mesmo com toques juntos; sair e já estar à venda não guardam", async () => {
    const id = await piece({ stock: 2, available: false });
    expect(await Promise.all([1, 2, 3].map(() => toggleProductAvailable(id, true)))).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect([(await row(id)).available, await spun(id)]).toEqual([true, ["BACK 1"]]);
    await toggleProductAvailable(id, true);
    await toggleProductAvailable(id, false);
    expect([(await row(id)).available, await spun(id)]).toEqual([false, ["BACK 1"]]);
    // a página da equipe manda só o id e o endereço da loja
    await setProductAvailable(shop(fashion), id);
    expect(await spun(id)).toEqual(["BACK 1", "BACK 1"]);
  });
  it("esgotada não volta; loja de outro ramo volta sem guardar; de outra loja não é achada", async () => {
    const [out, gift] = [await piece({ stock: 0, available: false }), await piece({ available: false }, null, other)];
    expect(await toggleProductAvailable(out, true)).toMatchObject({ ok: false, code: "NO_STOCK" });
    expect(await toggleProductAvailable(gift, true)).toMatchObject({ ok: false });
    me = { store: other };
    expect(await toggleProductAvailable(gift, true)).toEqual({ ok: true });
    expect([(await row(gift)).available, await spun(gift), await spun(out)]).toEqual([true, [], []]);
    expect(alerted).toEqual([[gift]]);
  });
  it("ligar e salvar a ficha ao mesmo tempo não travam um ao outro", async () => {
    const ids = await Promise.all([1, 2, 3].map(() => piece({ stock: 2, available: false })));
    const all = await Promise.all(ids.flatMap((id) => [toggleProductAvailable(id, true), save(id, { stock: "5", stockBefore: "2", available: "on" })]));
    expect(all.every((r) => r?.ok)).toBe(true);
    for (const id of ids) expect(await row(id)).toEqual({ stock: 5, available: true });
  });
});
