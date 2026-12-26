/**
 * Segunda categoria e outra cidade: a busca com escopo, os cupons da categoria, os cupons
 * das favoritas e o sitemap batem com o que a página da categoria e a lista mostram.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";
import { getActiveCoupons, getCouponsForStores } from "@/lib/queries/public";
import { getSearchIndex, search } from "@/lib/search";
import { DEFAULT_CITY } from "@/lib/served-cities";
import sitemap from "@/app/sitemap";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const TAG = `vtcat${randomUUID().slice(0, 6)}`;
// palavra inventada para achar só a loja do teste
const WORD = "quiriquimbau";
const ids = { extraStore: "", piacatuStore: "", extraCoupon: "", piacatuCoupon: "", catPiacatu: "", catExtra: "" };
let extraSlug = "";

beforeAll(async () => {
  const base = await db.store.findFirstOrThrow({
    where: { status: "ACTIVE", deletedAt: null, category: { slug: { not: "farmacias" } } },
    select: { ownerId: true, categoryId: true },
  });
  const farmacias = await db.category.findUniqueOrThrow({ where: { slug: "farmacias" }, select: { id: true } });
  const catPiacatu = await db.category.create({ data: { slug: `${TAG}-so-piacatu`, name: `Só Piacatu ${TAG}` } });
  const catExtra = await db.category.create({ data: { slug: `${TAG}-extra`, name: `Extra ${TAG}` } });
  ids.catPiacatu = catPiacatu.id;
  ids.catExtra = catExtra.id;

  // mercado de Rinópolis com Farmácias como segunda categoria (e a categoria nova também não é a principal)
  const extra = await db.store.create({
    data: {
      slug: `${TAG}-mercado`,
      name: `Mercado ${WORD}`,
      ownerId: base.ownerId,
      categoryId: base.categoryId,
      extraCategoryId: farmacias.id,
      products: { create: { name: "Item da sacola", price: 1000 } },
      city: DEFAULT_CITY.name,
      state: DEFAULT_CITY.uf,
      status: "ACTIVE",
    },
    select: { id: true, slug: true },
  });
  ids.extraStore = extra.id;
  extraSlug = extra.slug;
  ids.extraCoupon = (
    await db.coupon.create({
      data: { storeId: extra.id, code: `${TAG}A`.toUpperCase(), title: "5% no mercado", discountType: "PERCENT", discountValue: 5, active: true },
      select: { id: true },
    })
  ).id;

  // loja de Piacatu, única da categoria nova
  const pia = await db.store.create({
    data: {
      slug: `${TAG}-piacatu`,
      name: `Loja Piacatu ${TAG}`,
      ownerId: base.ownerId,
      categoryId: catPiacatu.id,
      products: { create: { name: "Item da sacola", price: 1000 } },
      city: "Piacatu",
      state: "SP",
      status: "ACTIVE",
    },
    select: { id: true },
  });
  ids.piacatuStore = pia.id;
  ids.piacatuCoupon = (
    await db.coupon.create({
      data: { storeId: pia.id, code: `${TAG}B`.toUpperCase(), title: "10% em Piacatu", discountType: "PERCENT", discountValue: 10, active: true },
      select: { id: true },
    })
  ).id;
  clearPublicCache();
});

afterAll(async () => {
  await db.coupon.deleteMany({ where: { id: { in: [ids.extraCoupon, ids.piacatuCoupon] } } });
  await db.store.deleteMany({ where: { id: { in: [ids.extraStore, ids.piacatuStore] } } });
  await db.category.deleteMany({ where: { id: { in: [ids.catPiacatu, ids.catExtra] } } });
  clearPublicCache();
  await db.$disconnect();
});

describe("segunda categoria da loja", () => {
  it("a busca com escopo na categoria inclui quem a tem como segunda categoria", async () => {
    await getSearchIndex(DEFAULT_CITY);
    await getSearchIndex(DEFAULT_CITY);
    const r = await search(WORD, { category: "farmacias" });
    expect(r.stores.map((s) => s.id)).toContain(ids.extraStore);
  });

  it("os cupons da categoria incluem os de quem a tem como segunda categoria", async () => {
    const coupons = await getActiveCoupons(500, "farmacias");
    expect(coupons.map((c) => c.id)).toContain(ids.extraCoupon);
  });
});

describe("favoritas de outra cidade", () => {
  it("os cupons das favoritas não dependem da cidade escolhida", async () => {
    // a vitrine de Rinópolis não mostra o cupom de Piacatu...
    expect((await getActiveCoupons(500)).map((c) => c.id)).not.toContain(ids.piacatuCoupon);
    // ...mas a faixa das favoritas mostra
    const fav = await getCouponsForStores([ids.piacatuStore, ids.extraStore]);
    expect(fav.map((c) => c.id).sort()).toEqual([ids.extraCoupon, ids.piacatuCoupon].sort());
    expect(await getCouponsForStores([])).toEqual([]);
  });
});

describe("sitemap", () => {
  it("lista só categorias com loja na cidade padrão (a que os robôs veem), contando a segunda categoria", async () => {
    await db.store.update({ where: { id: ids.extraStore }, data: { extraCategoryId: ids.catExtra } });
    try {
      const urls = (await sitemap()).map((u) => u.url);
      expect(urls.some((u) => u.endsWith(`/categoria/${TAG}-so-piacatu`))).toBe(false);
      expect(urls.some((u) => u.endsWith(`/categoria/${TAG}-extra`))).toBe(true);
      // a página da loja abre de qualquer cidade e continua no sitemap
      expect(urls.some((u) => u.endsWith(`/loja/${TAG}-piacatu`))).toBe(true);
      expect(urls.some((u) => u.endsWith(`/loja/${extraSlug}`))).toBe(true);
    } finally {
      const farmacias = await db.category.findUniqueOrThrow({ where: { slug: "farmacias" }, select: { id: true } });
      await db.store.update({ where: { id: ids.extraStore }, data: { extraCategoryId: farmacias.id } });
    }
  });
});
