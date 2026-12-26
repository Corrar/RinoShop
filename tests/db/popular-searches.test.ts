import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getSearchIndex, popularSearches } from "@/lib/search";
import { clearPublicCache } from "@/lib/public-cache";
import { DEFAULT_CITY, servedCityBySlug } from "@/lib/served-cities";

// dados próprios (prefixo único nos visitantes): o banco local é compartilhado com outros testes
const TAG = `vitest-popular-${randomUUID().slice(0, 8)}`;
const GOOD = "calabresa pizza";
const POISONED = ["calabresa porra", "pizza zzgolpezz"];
const FEW = "pizza calabresa calabresa";

const PIACATU = servedCityBySlug("piacatu")!;
/** item vendido nas duas cidades, mas buscado só em Piacatu */
const SOLD_IN_BOTH = "zumbarolavt";
/** remédio com receita: a farmácia é achada, mas o nome dele não vira vitrine */
const RX = "tarjapretavt";

async function people(normalized: string, n: number, citySlug: string | null = null) {
  await db.searchLog.createMany({
    data: Array.from({ length: n }, (_, i) => ({ query: normalized, normalized, resultsCount: 5, visitor: `${TAG}-${i}`, citySlug })),
  });
}

async function popularNow(city = DEFAULT_CITY) {
  clearPublicCache();
  const idx = await getSearchIndex(city);
  return idx.popular.map((p) => p.normalized);
}

beforeAll(async () => {
  // mais pessoas que os termos do seed: entra no topo sem depender da ordem
  await people(GOOD, 60);
  for (const q of POISONED) await people(q, 70);
  // uma pessoa só (mesmo aparelho repetindo) não basta
  await db.searchLog.createMany({
    data: Array.from({ length: 6 }, () => ({ query: FEW, normalized: FEW, resultsCount: 5, visitor: `${TAG}-sozinho` })),
  });
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.searchLog.deleteMany({ where: { visitor: { startsWith: TAG } } });
  await db.hiddenSearchTerm.deleteMany({ where: { normalized: { in: [GOOD, ...POISONED] } } });
  clearPublicCache();
  await db.$disconnect();
});

describe("buscas populares", () => {
  it("termo do catálogo buscado por várias pessoas entra; palavrão, termo inventado e uma pessoa só não", async () => {
    const list = await popularNow();
    expect(list).toContain(GOOD);
    for (const q of [...POISONED, FEW]) expect(list).not.toContain(q);
  });

  it("termo escondido pelo admin sai das populares", async () => {
    await db.hiddenSearchTerm.create({ data: { normalized: GOOD } });
    expect(await popularNow()).not.toContain(GOOD);
  });
});

describe("cada cidade tem as suas", () => {
  // palavra-chave de uma categoria ligada (Saúde) sem nenhuma loja na cidade: a busca não acha nada
  const EMPTY_CATEGORY = "fisioterapia";

  beforeAll(async () => {
    const base = await db.store.findFirstOrThrow({
      where: { status: "ACTIVE", deletedAt: null, category: { slug: "lanches" } },
      select: { ownerId: true, categoryId: true },
    });
    for (const city of [DEFAULT_CITY, PIACATU])
      await db.store.create({
        data: {
          ...base, slug: `${TAG}-${city.slug}`, name: "Casa Vt", city: city.name, state: city.uf, status: "ACTIVE",
          // os dois termos existem nas duas cidades: só a cidade da busca separa um do outro
          products: { create: [{ name: "Zumbarolavt", price: 1000 }, { name: "Pizza calabresa", price: 1000 }, { name: "Tarjapretavt 50mg", price: 1000, requiresPrescription: true }] },
        },
      });
    await people(SOLD_IN_BOTH, 65, PIACATU.slug);
    await people(EMPTY_CATEGORY, 64, PIACATU.slug);
    await people(RX, 66, PIACATU.slug);
    await db.hiddenSearchTerm.deleteMany({ where: { normalized: { in: [GOOD, SOLD_IN_BOTH, EMPTY_CATEGORY] } } });
  });

  it("o que só Piacatu buscou não aparece em Rinópolis, nem o contrário (busca antiga, sem cidade, é da primeira)", async () => {
    const [here, there] = [await popularNow(DEFAULT_CITY), await popularNow(PIACATU)];
    expect(there).toContain(SOLD_IN_BOTH);
    expect(here).not.toContain(SOLD_IN_BOTH);
    expect(here).toContain(GOOD);
    expect(there).not.toContain(GOOD);
  });

  it("remédio com receita não aparece em alta, mesmo com muita gente buscando", async () => {
    expect(await popularNow(PIACATU)).not.toContain(RX);
  });

  it("termo que só existe numa categoria sem loja fica de fora: o toque abriria uma busca vazia", async () => {
    const keywords = (await db.category.findFirstOrThrow({ where: { active: true, slug: "saude" }, select: { keywords: true } })).keywords;
    expect(keywords).toContain(EMPTY_CATEGORY);
    expect(await popularNow(PIACATU)).not.toContain(EMPTY_CATEGORY);
  });

  it("o admin continua vendo as de todas as cidades, com as pessoas somadas", async () => {
    await people(GOOD, 5, PIACATU.slug);
    clearPublicCache();
    const all = await popularSearches(100);
    const count = (q: string) => all.find((p) => p.normalized === q)?.count;
    expect(count(SOLD_IN_BOTH)).toBe(65);
    expect(count(GOOD)).toBe(60 + 5);
    const there = await popularSearches(100, PIACATU);
    expect(there.find((p) => p.normalized === GOOD)?.count).toBe(5);
  });
});
