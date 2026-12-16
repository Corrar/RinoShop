import { describe, expect, it, vi } from "vitest";

const calls: { key: string; max: number; weight: number }[] = [];
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: async (key: string, max: number, _w: number, weight = 1) => (calls.push({ key, max, weight }), { ok: true, remaining: 0, retryAfterSec: 1 }),
}));
vi.mock("@/lib/db", () => ({ db: { store: { findFirst: async () => ({ status: "ACTIVE" }) } } }));

const { takeAiBudget } = await import("@/lib/ai-budget-server");

describe("takeAiBudget", () => {
  it("gasta o número de leituras pedido em cada cota (hora e dia)", async () => {
    await takeAiBudget("product-photo", "u1", { perHour: 10, perDay: 100 }, 4);
    expect(calls.map((c) => c.weight)).toEqual([4, 4]);
  });
});
