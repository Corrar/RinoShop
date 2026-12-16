import { describe, expect, it } from "vitest";
import { checklistItems } from "@/lib/queries/merchant";

const hours = JSON.stringify({ mon: [{ open: "08:00", close: "18:00" }] });
const complete = { logoUrl: "/l.png", coverUrl: "/c.png", description: "Farmácia com tudo para a sua saúde.", openingHours: hours };

describe("checklist do início do painel", () => {
  it("loja comum: pede 3 produtos", () => {
    const c = checklistItems({ ...complete, catalogOnRequest: false }, { products: 0, coupons: 1 });
    expect(c.items.find((i) => i.key === "produtos")?.done).toBe(false);
    expect(c.done).toBeLessThan(c.total);
  });

  it("produtos sob consulta: não pede cadastro de produtos e a lista fecha", () => {
    const c = checklistItems({ ...complete, catalogOnRequest: true }, { products: 0, coupons: 1 });
    expect(c.items.some((i) => i.key === "produtos")).toBe(false);
    expect(c.done).toBe(c.total);
  });
});
