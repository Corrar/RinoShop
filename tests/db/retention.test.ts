/** Privacidade: o limite de tentativas não guarda IP puro, e buscas antigas perdem o vínculo com a conta. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { rateLimit, rateLimitStoreKey, resetRateLimit } from "@/lib/rate-limit";
import { purgeOldData, SEARCH_ACCOUNT_DAYS, SEARCH_KEEP_DAYS } from "@/lib/retention";

const IP = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
const KEY = `login:ip:${IP}:${randomUUID().slice(0, 6)}`;
const DAY = 86_400_000;
const userEmail = `vitest-retencao-${randomUUID().slice(0, 8)}@exemplo.com`;
const logIds: string[] = [];

afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { in: [rateLimitStoreKey(KEY), "vitest-retencao-vencida"] } } });
  await db.searchLog.deleteMany({ where: { id: { in: logIds } } });
  await db.user.deleteMany({ where: { email: userEmail } });
  await db.$disconnect();
});

describe("limite de tentativas sem IP puro", () => {
  it("guarda só um código do endereço, e conta e zera do mesmo jeito", async () => {
    expect((await rateLimit(KEY, 2, 60)).remaining).toBe(1);
    expect((await rateLimit(KEY, 2, 60)).remaining).toBe(0);
    expect(await db.rateLimit.count({ where: { key: { contains: IP } } })).toBe(0);
    expect(await db.rateLimit.count({ where: { key: rateLimitStoreKey(KEY) } })).toBe(1);
    await resetRateLimit(KEY);
    expect((await rateLimit(KEY, 2, 60)).remaining).toBe(1);
  });
});

describe("faxina diária", () => {
  it("buscas antigas perdem a conta, muito antigas somem, e janelas vencidas saem", async () => {
    const user = await db.user.create({ data: { email: userEmail, name: "Retenção", passwordHash: "x", role: "CUSTOMER" } });
    const now = Date.now();
    const mk = async (daysAgo: number) => {
      const r = await db.searchLog.create({
        data: { query: "pizza", normalized: "pizza", resultsCount: 1, userId: user.id, visitor: "vitest-visitante", createdAt: new Date(now - daysAgo * DAY) },
        select: { id: true },
      });
      logIds.push(r.id);
      return r.id;
    };
    const recent = await mk(5);
    const old = await mk(SEARCH_ACCOUNT_DAYS + 3);
    const ancient = await mk(SEARCH_KEEP_DAYS + 3);
    await db.rateLimit.create({ data: { key: "vitest-retencao-vencida", count: 1, resetAt: new Date(now - DAY) } });

    await purgeOldData(new Date(now));

    expect((await db.searchLog.findUnique({ where: { id: recent } }))?.userId).toBe(user.id);
    expect((await db.searchLog.findUnique({ where: { id: recent } }))?.visitor).toBe("vitest-visitante");
    // sem a conta e sem o código do visitante: não dá para religar à pessoa pelas buscas novas
    const oldRow = await db.searchLog.findUnique({ where: { id: old } });
    expect(oldRow?.userId).toBeNull();
    expect(oldRow?.visitor).toBeNull();
    expect(await db.searchLog.findUnique({ where: { id: ancient } })).toBeNull();
    expect(await db.rateLimit.count({ where: { key: "vitest-retencao-vencida" } })).toBe(0);
  });
});
