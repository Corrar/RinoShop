import { describe, expect, it } from "vitest";
import { itemCheckRules } from "@/lib/item-check/budget";

describe("cota do conferente", () => {
  it("cada pessoa tem um teto por dia bem menor que o de todas as lojas", () => {
    const rules = itemCheckRules("dona-1", "ACTIVE");
    const mine = rules.find((r) => r.key === "item-check-dia:dona-1")!;
    const all = rules.filter((r) => !r.key.includes("dona-1"));
    expect(mine.windowSec).toBe(86_400);
    expect(all.length).toBeGreaterThan(0);
    for (const r of all) expect(mine.max * 3).toBeLessThanOrEqual(r.max);
  });
});
