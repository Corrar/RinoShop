import { describe, expect, it } from "vitest";
import { memoryRateLimit } from "@/lib/rate-limit";

describe("memoryRateLimit", () => {
  it("libera até o limite e depois recusa, com tempo de espera", () => {
    const key = `t:${Math.random()}`;
    const r = Array.from({ length: 4 }, () => memoryRateLimit(key, 3, 60));
    expect(r.map((x) => x.ok)).toEqual([true, true, true, false]);
    expect(r[3].retryAfterSec).toBeGreaterThan(0);
    expect(memoryRateLimit(`outra:${Math.random()}`, 3, 60).ok).toBe(true);
  });
});
