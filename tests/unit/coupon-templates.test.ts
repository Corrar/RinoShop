import { describe, expect, it } from "vitest";
import { COUPON_TEMPLATES } from "@/components/painel/coupon-utils";

describe("modelos de cupom do painel", () => {
  it("o modelo Boas-vindas liga a regra de primeiro pedido (a promessa do título vale de verdade)", () => {
    const t = COUPON_TEMPLATES.find((x) => x.key === "boas-vindas");
    expect(t?.coupon.firstOrderOnly).toBe(true);
    expect(t?.coupon.title).toMatch(/primeira compra/i);
  });

  it("os outros modelos não prendem o cupom ao primeiro pedido", () => {
    for (const t of COUPON_TEMPLATES.filter((x) => x.key !== "boas-vindas")) expect(t.coupon.firstOrderOnly ?? false).toBe(false);
  });
});
