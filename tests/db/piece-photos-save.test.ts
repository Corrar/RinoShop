/** Salvar a peça com várias fotos: grava, mantém com a tela antiga, promove a próxima, e a denúncia mostra todas. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));

import { saveProduct } from "@/app/painel/produtos/actions";
import { getStoreMenu } from "@/lib/queries/store-page";
import { listReports } from "@/lib/reports";

const TAG = `fotospeca-${randomUUID().slice(0, 8)}`;
const [A, B, C, D] = [1, 2, 3, 4].map((n) => `/api/uploads/00000000-0000-4000-8000-00000000000${n}.webp`);
const J = JSON.stringify;
let ownerId = "";
let fashion: Record<string, unknown> = {};
let other: Record<string, unknown> = {};
let beauty: Record<string, unknown> = {};
let id = "";

async function save(fields: Record<string, string>, product = id) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ id: product, name: "Vestido", description: "", price: "99,00", promoPrice: "", imageUrl: A, section: "Vestidos", tags: "", options: "[]", available: "on", availableBefore: "1", ...fields })) fd.set(k, v);
  try {
    return await saveProduct(null, fd);
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const, message: "" };
    throw e;
  }
}
const row = () => db.product.findUniqueOrThrow({ where: { id }, select: { imageUrl: true, photos: true } });

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Teste", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  const make = async (slug: string, name: string) => {
    const cat = await db.category.upsert({ where: { slug }, update: {}, create: { slug, name }, select: { id: true } });
    const s = await db.store.create({ data: { slug: `${TAG}-${slug}`, ownerId, categoryId: cat.id, name: "Boutique da Praça", offersServices: false }, include: { category: true } });
    return s as unknown as Record<string, unknown>;
  };
  fashion = await make("moda", "Moda");
  other = await make("presentes", "Presentes");
  beauty = await make("beleza", "Beleza");
});
beforeEach(async () => {
  me = { store: fashion };
  await db.product.deleteMany({ where: { store: { ownerId } } });
  id = (await db.product.create({ data: { storeId: fashion.id as string, name: "Vestido", price: 9900, section: "Vestidos", imageUrl: A, photos: [{ url: B, c: "az" }] } })).id;
});
afterAll(async () => {
  await db.report.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
});

describe("fotos da peça", () => {
  const before = J([{ url: B, c: "az" }]);
  it("grava as que vieram, limpas", async () => {
    expect(await save({ photos: J([{ url: B, c: "az" }, { url: C }, { url: A }, { url: "https://outro.site/x.png" }]), photosBefore: before })).toMatchObject({ ok: true });
    expect(await row()).toEqual({ imageUrl: A, photos: [{ url: B, c: "az" }, { url: C }] });
    await save({ photos: "[]", photosBefore: J([{ url: B, c: "az" }, { url: C }]) });
    expect((await row()).photos).toEqual([]);
  });
  it("tela antiga, sem o campo, ou com lixo nele: as fotos ficam", async () => {
    await save({ price: "89,00" });
    expect((await row()).photos).toEqual([{ url: B, c: "az" }]);
    await save({ photos: "não é json" });
    expect((await row()).photos).toEqual([{ url: B, c: "az" }]);
  });
  it("outra como principal; e sem principal a próxima assume", async () => {
    await save({ imageUrl: B, photos: J([{ url: A }]), photosBefore: before });
    expect(await row()).toEqual({ imageUrl: B, photos: [{ url: A }] });
    await save({ imageUrl: "" });
    expect(await row()).toEqual({ imageUrl: A, photos: [] });
  });
  it("mudou em outro aparelho: quem não mexeu nas fotos não desfaz, quem mexeu é avisado", async () => {
    await db.product.update({ where: { id }, data: { photos: [{ url: C }] } });
    await save({ price: "89,00", photos: before, photosBefore: before });
    expect((await row()).photos).toEqual([{ url: C }]);
    expect(await save({ photos: J([{ url: D }]), photosBefore: before })).toMatchObject({ ok: false, message: expect.stringMatching(/outro aparelho.*fotos/) });
    expect((await row()).photos).toEqual([{ url: C }]);
  });
  it("peça nova já nasce com as fotos", async () => {
    await save({ name: "Saia", photos: J([{ url: C }]), photosBefore: "[]" }, "");
    expect(await db.product.findFirstOrThrow({ where: { storeId: fashion.id as string, name: "Saia" } })).toMatchObject({ imageUrl: A, photos: [{ url: C }] });
  });
  it("serviço: grava as fotos, a página da loja recebe, e a tela antiga não apaga", async () => {
    me = { store: beauty };
    await save({ name: "Design de sobrancelha", section: "Sobrancelha", durationMin: "30", photos: J([{ url: C }, { url: D }]), photosBefore: "[]" }, "");
    const one = await db.product.findFirstOrThrow({ where: { storeId: beauty.id as string } });
    expect(one).toMatchObject({ imageUrl: A, photos: [{ url: C }, { url: D }] });
    expect((await getStoreMenu(beauty.id as string)).find((p) => p.id === one.id)?.photos).toEqual([{ url: C }, { url: D }]);
    await save({ name: "Design de sobrancelha", section: "Sobrancelha", durationMin: "30" }, one.id);
    expect((await db.product.findUniqueOrThrow({ where: { id: one.id } })).photos).toEqual([{ url: C }, { url: D }]);
  });
  it("outra loja não grava fotos", async () => {
    me = { store: other };
    await save({ name: "Caneca", photos: J([{ url: C }]) }, "");
    expect((await db.product.findFirstOrThrow({ where: { storeId: other.id as string } })).photos).toEqual([]);
  });
  it("a página da loja e a denúncia recebem as fotos", async () => {
    expect((await getStoreMenu(fashion.id as string)).find((p) => p.id === id)?.photos).toEqual([{ url: B, c: "az" }]);
    await db.report.create({ data: { target: "PRODUCT", reason: "OTHER", storeId: fashion.id as string, productId: id } });
    expect((await listReports()).open.find((r) => r.product?.id === id)?.product?.photos).toEqual([{ url: B, c: "az" }]);
  });
});
