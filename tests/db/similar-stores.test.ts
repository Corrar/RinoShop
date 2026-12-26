/** Quem abre o link de uma loja de Três Lagoas sem ter escolhido cidade vê lojas de lá, não de Rinópolis (a cidade padrão). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getSimilarStores } from "@/lib/queries/public";

const TAG = `parecidas-${randomUUID().slice(0, 8)}`;
const category = { slug: "" };

beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true, slug: true } });
  category.slug = cat.slug;
  const owner = await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  for (const [key, city, state] of [["ms1", "Três Lagoas", "MS"], ["ms2", "Três Lagoas", "MS"], ["sp1", "Rinópolis", "SP"], ["sp2", "Rinópolis", "SP"], ["fora", "Bauru", "SP"]])
    await db.store.create({
      data: { slug: `${TAG}-${key}`, ownerId: owner.id, categoryId: cat.id, name: key, city, state, status: "ACTIVE", ratingAvg: 5, ratingCount: 900, verified: true },
    });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const similarTo = async (key: string) => {
  const store = await db.store.findUniqueOrThrow({ where: { slug: `${TAG}-${key}` }, select: { id: true, city: true, state: true } });
  const { stores, inChosenCity } = await getSimilarStores({ ...store, category });
  const rows = await db.store.findMany({ where: { id: { in: stores.map((s) => s.id) } }, select: { city: true, state: true } });
  return { slugs: stores.map((s) => s.slug), cities: [...new Set(rows.map((r) => `${r.city}/${r.state}`))], inChosenCity };
};

describe("lojas parecidas no fim da página da loja", () => {
  it("são da cidade da loja aberta, não da cidade padrão", async () => {
    const ms = await similarTo("ms1");
    expect(ms.cities).toEqual(["Três Lagoas/MS"]);
    expect(ms.slugs).toContain(`${TAG}-ms2`);
    expect(ms.slugs).not.toContain(`${TAG}-ms1`);
    // "Ver mais" abre a categoria da cidade escolhida: aqui levaria para Rinópolis
    expect(ms.inChosenCity).toBe(false);
  });

  it("na cidade que a pessoa está vendo, com o 'Ver mais'", async () => {
    const sp = await similarTo("sp1");
    expect(sp.cities).toEqual(["Rinópolis/SP"]);
    expect(sp.slugs).toContain(`${TAG}-sp2`);
    expect(sp.inChosenCity).toBe(true);
  });

  it("loja de cidade não atendida não mostra nenhuma", async () => {
    expect((await similarTo("fora")).slugs).toEqual([]);
  });
});
