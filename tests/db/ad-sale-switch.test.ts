/** Desligar "À venda" só para as vendas: o destaque que a loja já pagou roda até o fim. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const { getCategoryTop, getFeaturedStores, getHeroSlides } = await import("@/lib/queries/public");
const { getSearchIndex, search } = await import("@/lib/search");

const TAG = `venda-${randomUUID().slice(0, 8)}`;
const TYPES = ["HOME_HERO", "HOME_FEATURED", "CATEGORY_TOP", "SEARCH_TOP"];
let ownerId = "";
let categoryId = "";
let storeId = "";
let onSale: string[] = [];

beforeAll(async () => {
  const products = await db.adProduct.findMany({ where: { type: { in: TYPES } } });
  onSale = products.filter((p) => p.active).map((p) => p.id);
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  categoryId = (await db.category.create({ data: { slug: TAG, name: `Categoria ${TAG}`, sortOrder: 900 }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId, name: "Quitanda Zarabela", status: "ACTIVE" }, select: { id: true } })).id;
  const now = Date.now();
  for (const p of products)
    await db.promotion.create({
      data: { storeId, adProductId: p.id, title: "Anúncio pago", startsAt: new Date(now - 60_000), endsAt: new Date(now + 86_400_000), days: 1, amount: 1000, status: "ACTIVE" },
    });
});
afterAll(async () => {
  await db.adProduct.updateMany({ where: { id: { in: onSale } }, data: { active: true } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.category.deleteMany({ where: { id: categoryId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  clearPublicCache();
  await db.$disconnect();
});

it("espaço fora de venda: o destaque já pago continua no Início, na categoria e na busca", async () => {
  await db.adProduct.updateMany({ where: { id: { in: onSale } }, data: { active: false } });
  try {
    clearPublicCache();
    await getSearchIndex(); // a primeira chamada pode servir o índice antigo enquanto refaz
    await getSearchIndex();
    const shown = {
      banner: (await getHeroSlides()).some((s) => s.store.id === storeId),
      destaque: (await getFeaturedStores()).some((s) => s.store.id === storeId),
      categoria: (await getCategoryTop(categoryId)).some((s) => s.store.id === storeId),
      busca: (await search("zarabela")).stores.some((s) => s.id === storeId && s.sponsored),
    };
    expect(shown).toEqual({ banner: true, destaque: true, categoria: true, busca: true });
  } finally {
    await db.adProduct.updateMany({ where: { id: { in: onSale } }, data: { active: true } });
  }
});
