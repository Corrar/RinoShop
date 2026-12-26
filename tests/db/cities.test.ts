/**
 * Vitrine por cidade: cada cidade vê só as lojas dela (lista, categorias, cupons, busca);
 * a página da loja abre por link direto de qualquer cidade.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";
import { getActiveCoupons, getAllStoreCards, getCategories, storeIsVisible } from "@/lib/queries/public";
import { getSearchIndex, search } from "@/lib/search";
import { DEFAULT_CITY, SERVED_CITIES, SERVED_CITIES_TEXT, SERVED_CITIES_UF_TEXT, servedCityByName, servedCityBySlug } from "@/lib/served-cities";
import { cityCenterOf } from "@/lib/geo";

// a cidade "escolhida" no cookie, trocada por teste
let cookieCity: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "vitraa_cidade" && cookieCity ? { value: cookieCity } : undefined) }),
}));

const PIACATU = servedCityBySlug("piacatu")!;
const NAME = `Sorveteria Zimbabuca ${randomUUID().slice(0, 4)}`;
let storeId = "";
let couponId = "";

beforeAll(async () => {
  const base = await db.store.findFirstOrThrow({ where: { status: "ACTIVE", deletedAt: null }, select: { ownerId: true, categoryId: true } });
  const s = await db.store.create({
    data: {
      slug: `vt-piacatu-${randomUUID().slice(0, 8)}`,
      products: { create: { name: "Item da sacola", price: 1000 } },
      name: NAME,
      ownerId: base.ownerId,
      categoryId: base.categoryId,
      city: "Piacatu",
      state: "SP",
      status: "ACTIVE",
    },
    select: { id: true, slug: true },
  });
  storeId = s.id;
  couponId = (
    await db.coupon.create({
      data: { storeId, code: `PIA${randomUUID().slice(0, 5).toUpperCase()}`, title: "10% em Piacatu", discountType: "PERCENT", discountValue: 10, active: true },
      select: { id: true },
    })
  ).id;
  clearPublicCache();
});

afterEach(() => {
  cookieCity = undefined;
});

afterAll(async () => {
  await db.coupon.deleteMany({ where: { id: couponId } });
  await db.store.deleteMany({ where: { id: storeId } });
  clearPublicCache();
  await db.$disconnect();
});

describe("cidades atendidas", () => {
  it("Rinópolis, Piacatu, Parapuã, Martinópolis, Salmourão e Três Lagoas, com nome sem acento e caixa diferente", () => {
    expect(SERVED_CITIES.map((c) => c.name)).toEqual(["Rinópolis", "Piacatu", "Parapuã", "Martinópolis", "Salmourão", "Três Lagoas"]);
    expect(SERVED_CITIES_TEXT).toBe("Rinópolis, Piacatu, Parapuã, Martinópolis, Salmourão e Três Lagoas");
    expect(SERVED_CITIES_UF_TEXT).toBe("Rinópolis, Piacatu, Parapuã, Martinópolis e Salmourão (SP), e Três Lagoas (MS)");
    expect(servedCityByName("TRES LAGOAS", "ms")?.id).toBe(5008305);
    expect(servedCityByName("Três Lagoas", "SP")).toBeNull();
    expect(servedCityBySlug("tres-lagoas")?.name).toBe("Três Lagoas");
    expect(servedCityByName("SALMOURAO", "sp")?.id).toBe(3545100);
    expect(servedCityBySlug("salmourao")?.name).toBe("Salmourão");
    expect(servedCityByName("MARTINOPOLIS", "sp")?.id).toBe(3529203);
    expect(servedCityBySlug("martinopolis")?.name).toBe("Martinópolis");
    expect(servedCityByName("parapua", "SP")?.id).toBe(3536000);
    expect(servedCityBySlug("parapua")?.name).toBe("Parapuã");
    expect(servedCityByName("RINOPOLIS", "sp")?.slug).toBe("rinopolis");
    expect(servedCityByName("Piacatu", "MG")).toBeNull();
    // pino aproximado no centro da cidade da loja
    expect(cityCenterOf("Piacatu", "SP")).toEqual(PIACATU.center);
    expect(cityCenterOf("Tupã", "SP")).toEqual(DEFAULT_CITY.center);
  });
});

describe("vitrine por cidade", () => {
  it("sem escolha (Rinópolis): a loja de Piacatu não aparece em lista, cupons nem busca", async () => {
    const cards = await getAllStoreCards();
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.some((c) => c.id === storeId)).toBe(false);
    expect((await getActiveCoupons(500)).some((c) => c.store.id === storeId)).toBe(false);
    await getSearchIndex(DEFAULT_CITY);
    expect((await search("zimbabuca")).stores.some((s) => s.id === storeId)).toBe(false);
  });

  it("escolhendo Piacatu: só as lojas de Piacatu, com categorias e cupons de lá", async () => {
    cookieCity = "piacatu";
    const cards = await getAllStoreCards();
    expect(cards.map((c) => c.id)).toEqual([storeId]);
    const withStores = (await getCategories()).filter((c) => c.count > 0);
    expect(withStores).toHaveLength(1);
    expect((await getActiveCoupons(500)).map((c) => c.store.id)).toEqual([storeId]);
    await getSearchIndex(PIACATU);
    await getSearchIndex(PIACATU);
    expect((await search("zimbabuca")).stores[0]?.id).toBe(storeId);
  });

  it("cidade escrita na busca: dá para procurar nela sem trocar a do app", async () => {
    await getSearchIndex(PIACATU);
    expect((await search("zimbabuca em Piacatu")).stores.some((s) => s.id === storeId)).toBe(false);
    expect((await search("zimbabuca em Piacatu", { city: PIACATU })).stores[0]?.id).toBe(storeId);
  });

  it("cookie inválido volta para a cidade padrão; link direto da loja abre de qualquer cidade", async () => {
    cookieCity = "atlantida";
    expect((await getAllStoreCards()).some((c) => c.id === storeId)).toBe(false);
    const slug = (await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { slug: true } })).slug;
    expect(await storeIsVisible(slug)).toBe(true);
  });
});
