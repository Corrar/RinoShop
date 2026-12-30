/** Loja de roupa na busca e no Início: tamanho e cor com unidade encontram a peça, e a vendida não aparece. As outras lojas seguem como antes. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";
import { getDailyDeals, getPhotoTiles } from "@/lib/queries/public";
import { getSearchIndex, search } from "@/lib/search";
import { DEFAULT_CITY } from "@/lib/served-cities";
import { axisGroup } from "@/lib/variants";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const TAG = `roupa-${randomUUID().slice(0, 8)}`;
const made: string[] = [];
let ownerId = "";
const id: Record<string, string> = {};

const categoryOf = async (slug: string, name: string) => {
  const found = await db.category.findUnique({ where: { slug }, select: { id: true } });
  if (found) return found.id;
  const c = await db.category.create({ data: { slug, name, icon: "tag", color: "#888888", keywords: "" }, select: { id: true } });
  made.push(c.id);
  return c.id;
};
const store = async (slug: string, categoryId: string) =>
  (await db.store.create({ data: { slug: `${TAG}-${slug}`, ownerId, categoryId, name: `Boutique da Praça ${slug}`, city: DEFAULT_CITY.name, state: DEFAULT_CITY.uf, status: "ACTIVE" }, select: { id: true } })).id;
const OPTIONS = [
  axisGroup("size", ["G", "GG", "38"].map((name) => ({ id: `t${name.toLowerCase()}`, name }))),
  axisGroup("color", ["Azul", "Vermelho"].map((name) => ({ id: name.toLowerCase(), name }))),
];
const piece = async (storeId: string, name: string, stock: number | null, qty: [string, string, number][] = []) => {
  const p = await db.product.create({
    data: { storeId, name, description: "", section: "Peças", price: 10000, promoPrice: 8000, stock, imageUrl: `/api/uploads/${randomUUID()}.webp`, options: qty.length ? OPTIONS : [], variants: { create: qty.map(([sizeId, colorId, q]) => ({ sizeId, colorId, qty: q })) } },
    select: { id: true },
  });
  return p.id;
};

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const moda = await store("moda", await categoryOf("moda", "Moda e Roupas"));
  const bazar = await store("bazar", await categoryOf("casa", "Casa"));
  id.vestido = await piece(moda, "Zumbaído longo", 2, [["tgg", "azul", 2], ["t38", "vermelho", 0]]);
  id.vendido = await piece(moda, "Zumbaído curto", 0, [["tg", "vermelho", 0]]);
  id.livre = await piece(moda, "Zumbaído solto", null);
  id.bazar = await piece(bazar, "Zumbaído de mesa", 0);
  clearPublicCache();
  await getSearchIndex();
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.category.deleteMany({ where: { id: { in: made } } });
  clearPublicCache();
  await db.$disconnect();
});

const found = async (q: string) => {
  const r = await search(q);
  return new Set([...r.products.map((p) => p.id), ...r.stores.flatMap((s) => s.matchedProducts.map((p) => p.id))]);
};

describe("busca", () => {
  it("a peça vendida não aparece; a de outro ramo segue como antes", async () => {
    const ids = await found("zumbaido");
    expect(ids).toContain(id.vestido);
    expect(ids).toContain(id.livre);
    expect(ids).not.toContain(id.vendido);
    expect(ids).toContain(id.bazar);
  });
  it("o tamanho e a cor que têm unidade contam como palavra da peça", async () => {
    const docs = (await getSearchIndex()).stores.flatMap((s) => s.products);
    const tokens = docs.find((p) => p.id === id.vestido)!.fields.flatMap((f) => f.tokens);
    expect(tokens).toEqual(expect.arrayContaining(["gg", "azul"]));
    expect(tokens).not.toContain("38");
    expect(tokens.join(" ")).not.toContain("vermelh");
    expect(await found("zumbaido azul")).toContain(id.vestido);
    expect(await found("zumbaido gg")).toContain(id.vestido);
  });
  it("cor de peça não faz a loja aparecer em outra busca", async () => {
    const s = (await getSearchIndex()).stores.find((x) => x.products.some((p) => p.id === id.vestido))!;
    expect(s.fields.flatMap((f) => f.tokens)).not.toContain("azul");
  });
});

describe("Início", () => {
  it("nem as fotos nem as ofertas mostram peça vendida", async () => {
    const photos = (await getPhotoTiles(DEFAULT_CITY)).map((p) => p.id);
    expect(photos).toEqual(expect.arrayContaining([id.vestido, id.livre, id.bazar]));
    expect(photos).not.toContain(id.vendido);
    const deals = (await getDailyDeals(200)).map((p) => p.id);
    expect(deals).toEqual(expect.arrayContaining([id.vestido, id.livre]));
    expect(deals).not.toContain(id.vendido);
  });
});
