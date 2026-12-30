/** "Vendi" na página da equipe: o atendente vende só na própria loja; entregador e quem saiu, não. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string } | null = null;
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, updateTag: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));
vi.mock("@/lib/stock-alert", async (orig) => ({ ...(await orig<object>()), alertBackInStockLater: () => undefined }));
const { sellStaffPiece, undoStaffPiece } = await import("@/app/equipe/[slug]/produtos/piece-actions");
const { axisGroup, presetSizes, totalOf } = await import("@/lib/variants");
const { loadVariants } = await import("@/lib/variants-server");

const TAG = `equipe-peca-${randomUUID().slice(0, 8)}`;
const SIZE = axisGroup("size", presetSizes[0].sizes.slice(1, 3));
const [P, M] = SIZE.choices.map((c) => ({ s: c.id, c: "" }));
const cats: Record<string, string> = {};
const users: Record<string, string> = {};
let shop = { id: "", slug: "" }, other = { id: "", slug: "" };
let dress = "", bag = "", foreign = "";
const stock = async (id: string) => [(await db.product.findUniqueOrThrow({ where: { id } })).stock, totalOf((await loadVariants([id])).get(id) ?? [])];
const piece = async (storeId: string, name: string, qty: number[] | null, sum: number | null = null) => {
  const p = await db.product.create({ data: { storeId, name, price: 8000, options: qty ? [SIZE] : [], stock: qty ? qty[0] + qty[1] : sum } });
  if (qty) await db.productVariant.createMany({ data: qty.map((q, i) => ({ productId: p.id, sizeId: SIZE.choices[i].id, colorId: "", qty: q })) });
  return p.id;
};

beforeAll(async () => {
  for (const slug of ["moda", "presentes"]) cats[slug] = (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug } })).id;
  for (const name of ["dona", "ana", "caio", "saiu", "outra"]) users[name] = (await db.user.create({ data: { email: `${TAG}-${name}@teste.local`, name, passwordHash: "x", role: name === "dona" || name === "outra" ? "MERCHANT" : "CUSTOMER" } })).id;
  const make = (slug: string, ownerId: string) => db.store.create({ data: { slug, ownerId, categoryId: cats.moda, name: "Boutique da Praça", status: "ACTIVE" }, select: { id: true, slug: true } });
  shop = await make(TAG, users.dona);
  other = await make(`${TAG}-b`, users.outra);
  await db.storeStaff.createMany({
    data: [
      { storeId: shop.id, userId: users.ana, name: "Ana", role: "ATTENDANT", joinedAt: new Date() },
      { storeId: shop.id, userId: users.caio, name: "Caio", role: "COURIER", joinedAt: new Date() },
      { storeId: shop.id, userId: users.saiu, name: "Saiu", role: "ATTENDANT", joinedAt: new Date(), removedAt: new Date() },
    ],
  });
});
beforeEach(async () => {
  me = { id: users.ana };
  await db.store.update({ where: { id: shop.id }, data: { categoryId: cats.moda } });
  await db.product.deleteMany({ where: { storeId: { in: [shop.id, other.id] } } });
  dress = await piece(shop.id, "Vestido", [1, 2]);
  bag = await piece(shop.id, "Bolsa", null, 1);
  foreign = await piece(other.id, "Saia", [1, 1]);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [shop.id, other.id] } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(users) } } });
  await db.$disconnect();
});

describe("atendente", () => {
  it("vende o tamanho certo, some do estoque da loja e desfaz uma vez só", async () => {
    const r = await sellStaffPiece(shop.slug, dress, P);
    expect(r).toMatchObject({ ok: true, left: 0, stock: 2 });
    expect(await stock(dress)).toEqual([2, 2]);
    expect(await sellStaffPiece(shop.slug, dress, P)).toMatchObject({ ok: false, code: "GONE" });
    if (!r.ok) throw new Error("não vendeu");
    const spun = () => db.pieceMove.findMany({ where: { productId: dress }, select: { storeId: true, kind: true, sizeId: true, qty: true } });
    expect(await spun()).toEqual([{ storeId: shop.id, kind: "COUNTER", sizeId: P.s, qty: 1 }]);
    expect(await undoStaffPiece(shop.slug, dress, P, r.sale)).toMatchObject({ ok: true, stock: 3 });
    expect(await undoStaffPiece(shop.slug, dress, P, r.sale)).toMatchObject({ ok: true, stock: 3 });
    expect(await stock(dress)).toEqual([3, 3]);
    expect(await spun()).toEqual([]);
  });
  it("peça de um tamanho só: um toque, e ela sai de venda", async () => {
    expect(await sellStaffPiece(shop.slug, bag, null)).toMatchObject({ ok: true, stock: 0 });
    expect((await db.product.findUniqueOrThrow({ where: { id: bag } })).available).toBe(false);
  });
  it("sem quantidade: quem informa é o dono", async () => {
    await db.product.update({ where: { id: bag }, data: { stock: null } });
    expect(await sellStaffPiece(shop.slug, bag, null)).toMatchObject({ ok: false, code: "NO_QTY", message: "Peça ao dono da loja para informar a quantidade." });
  });
});

describe("quem não pode", () => {
  const refused = { ok: false, code: "NOT_FOUND" };
  it("peça de outra loja, pelo endereço dela ou pela própria", async () => {
    expect(await sellStaffPiece(other.slug, foreign, P)).toMatchObject(refused);
    expect(await sellStaffPiece(shop.slug, foreign, P)).toMatchObject(refused);
    expect(await undoStaffPiece(shop.slug, foreign, P, randomUUID())).toMatchObject({ ok: false });
    expect(await stock(foreign)).toEqual([2, 2]);
  });
  it("entregador, quem saiu da equipe, o dono de outra loja e quem não entrou", async () => {
    for (const id of [users.caio, users.saiu, users.outra, null]) {
      me = id ? { id } : null;
      expect(await sellStaffPiece(shop.slug, dress, M)).toMatchObject(refused);
      expect(await undoStaffPiece(shop.slug, dress, M, randomUUID())).toMatchObject(refused);
    }
    expect(await stock(dress)).toEqual([3, 3]);
  });
  it("loja de outro ramo não tem o “Vendi”", async () => {
    await db.store.update({ where: { id: shop.id }, data: { categoryId: cats.presentes } });
    expect(await sellStaffPiece(shop.slug, bag, null)).toMatchObject(refused);
    expect(await stock(bag)).toEqual([1, 0]);
  });
  it("dado estranho não derruba nem mexe em nada", async () => {
    for (const bad of [undefined, {}, 3, ["x"]]) expect((await sellStaffPiece(bad as never, bad as never, bad as never)).ok).toBe(false);
    expect((await sellStaffPiece(shop.slug, dress, { s: "nada", c: "" })).ok).toBe(false);
    expect(await stock(dress)).toEqual([3, 3]);
  });
});
