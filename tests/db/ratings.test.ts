import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { recalcStoreRating } from "@/lib/ratings";

// dados próprios (prefixo único): o banco local é compartilhado com outros testes
const TAG = `vitest-ratings-${randomUUID().slice(0, 8)}`;
let storeId = "";
const users: string[] = [];

beforeAll(async () => {
  const forno = await db.store.findUniqueOrThrow({ where: { slug: "pizzaria-forno-a-lenha" }, select: { ownerId: true, categoryId: true } });
  const store = await db.store.create({ data: { slug: TAG, name: "Loja Nota Teste", ownerId: forno.ownerId, categoryId: forno.categoryId } });
  storeId = store.id;
  for (const n of [1, 2]) {
    const u = await db.user.create({ data: { name: `Cliente ${n}`, email: `${TAG}-${n}@example.com`, passwordHash: "x" } });
    users.push(u.id);
  }
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("nota média da loja", () => {
  it("duas avaliações ao mesmo tempo entram as duas na média", async () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // a primeira segura a transação aberta depois de recalcular; a segunda chega no meio
    const first = db.$transaction(
      async (tx) => {
        await tx.review.create({ data: { storeId, userId: users[0], rating: 5 } });
        await recalcStoreRating(tx, storeId);
        await tx.$executeRaw`SELECT pg_sleep(0.8)`;
      },
      { timeout: 10_000 },
    );
    await sleep(250);
    const second = db.$transaction(
      async (tx) => {
        await tx.review.create({ data: { storeId, userId: users[1], rating: 1 } });
        await recalcStoreRating(tx, storeId);
      },
      { timeout: 10_000 },
    );
    await Promise.all([first, second]);

    const s = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ratingAvg: true, ratingCount: true } });
    expect(s.ratingCount).toBe(2);
    expect(s.ratingAvg).toBe(3);
  });
});
