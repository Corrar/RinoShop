/** Painel do admin: contagem de erros por origem e buscas por dia no fuso de Rinópolis. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getErrorLog, getSearchInsights } from "@/lib/queries/admin";

const TAG = `insights-${randomUUID().slice(0, 8)}`;
const searches: string[] = [];

afterAll(async () => {
  await db.errorLog.deleteMany({ where: { fingerprint: { startsWith: TAG } } });
  await db.searchLog.deleteMany({ where: { id: { in: searches } } });
  await db.$disconnect();
});

describe("página de Erros", () => {
  it("servidor e navegador somam todos os registros, não só as 100 linhas da lista", async () => {
    const before = await getErrorLog();
    const old = new Date("2001-01-01T00:00:00Z");
    await db.errorLog.createMany({
      data: [
        // erro de servidor antigo: fica fora das 100 linhas mais recentes
        { fingerprint: `${TAG}-srv`, source: "SERVER", message: TAG, count: 7, firstAt: old, lastAt: old },
        ...Array.from({ length: 100 }, (_, i) => ({ fingerprint: `${TAG}-c${i}`, source: "CLIENT", message: TAG, count: 1 })),
      ],
    });
    const after = await getErrorLog();
    expect(after.server - before.server).toBe(7);
    expect(after.browser - before.browser).toBe(100);
  });
});

describe("buscas por dia", () => {
  it("busca das 22h conta no dia de Rinópolis, não no dia seguinte (UTC)", async () => {
    const now = new Date("2031-05-12T12:00:00Z");
    const day = async () => (await getSearchInsights(5, now)).daily.find((d) => d.day === "2031-05-10")?.total ?? 0;
    const before = await day();
    // 22h de 10/05 em Rinópolis = 01h de 11/05 em UTC
    const s = await db.searchLog.create({ data: { query: "pizza", normalized: "pizza", resultsCount: 3, createdAt: new Date("2031-05-11T01:00:00Z") } });
    searches.push(s.id);
    expect((await day()) - before).toBe(1);
  });
});
