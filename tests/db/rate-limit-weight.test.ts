/** Cota com peso: um pedido de 5 fotos gasta 5 leituras de uma vez. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { rateLimit, rateLimitStoreKey } from "@/lib/rate-limit";

const KEY = `vitest-peso-${randomUUID().slice(0, 8)}`;

afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: rateLimitStoreKey(KEY) } });
  await db.$disconnect();
});

describe("rateLimit com peso", () => {
  it("soma o peso de cada uso e recusa quando passa do teto", async () => {
    expect((await rateLimit(KEY, 6, 60, 5)).ok).toBe(true);
    const second = await rateLimit(KEY, 6, 60, 2);
    expect(second.ok).toBe(false);
    expect(second.remaining).toBe(0);
  });
});
