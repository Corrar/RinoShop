import { describe, expect, it } from "vitest";
import { aiBudgetRules } from "@/lib/ai-budget";

const keys = (r: { key: string }[]) => r.map((x) => x.key);

describe("aiBudgetRules", () => {
  it("loja aprovada usa a cota por hora e a cota do dia de todos", () => {
    const r = aiBudgetRules("product-photo", "u1", "ACTIVE", { perHour: 10, perDay: 100 });
    expect(keys(r)).toEqual(["product-photo:u1", "product-photo:day"]);
    expect(r[1]).toMatchObject({ max: 100, windowSec: 86_400 });
  });

  it("loja em análise tem cota própria pequena e não mexe na cota das aprovadas", () => {
    const r = aiBudgetRules("product-photo", "u2", "PENDING", { perHour: 10, perDay: 100 });
    expect(keys(r)).toEqual(["product-photo:u2", "product-photo:pending:u2", "product-photo:day:pending"]);
    expect(r.find((x) => x.key === "product-photo:pending:u2")).toMatchObject({ max: 5, windowSec: 86_400 });
    expect(r.find((x) => x.key === "product-photo:day:pending")).toMatchObject({ max: 25 });
    expect(keys(r)).not.toContain("product-photo:day");
  });

  it("cota de pendentes nunca é zero quando a do dia existe", () => {
    const r = aiBudgetRules("image-frame", "u3", "PENDING", { perHour: 30, perDay: 2 });
    expect(r.find((x) => x.key === "image-frame:day:pending")?.max).toBe(1);
    expect(r.find((x) => x.key === "image-frame:pending:u3")?.max).toBe(15);
  });
});
