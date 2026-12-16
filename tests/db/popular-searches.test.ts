import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getSearchIndex } from "@/lib/search";
import { clearPublicCache } from "@/lib/public-cache";

// dados próprios (prefixo único nos visitantes): o banco local é compartilhado com outros testes
const TAG = `vitest-popular-${randomUUID().slice(0, 8)}`;
const GOOD = "calabresa pizza";
const POISONED = ["calabresa porra", "pizza zzgolpezz"];
const FEW = "pizza calabresa calabresa";

async function people(normalized: string, n: number) {
  await db.searchLog.createMany({
    data: Array.from({ length: n }, (_, i) => ({ query: normalized, normalized, resultsCount: 5, visitor: `${TAG}-${i}` })),
  });
}

async function popularNow() {
  clearPublicCache();
  const idx = await getSearchIndex();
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
