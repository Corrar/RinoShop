import { describe, expect, it } from "vitest";
import { benefitLine, benefitRule, benefitValue } from "@/lib/coupon-benefit";

const c = (discountType: string, discountValue: number, minOrder: number | null = null, firstOrderOnly = false) => ({ discountType, discountValue, minOrder, firstOrderOnly });
const flat = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;

describe("benefício do cupom", () => {
  it("valor", () => {
    expect(benefitValue(c("PERCENT", 5))).toBe("5% OFF");
    expect(flat(benefitValue(c("FIXED", 800)))).toBe("R$ 8 OFF");
    expect(flat(benefitValue(c("FIXED", 850)))).toBe("R$ 8,50 OFF");
    expect(benefitValue(c("FREE_DELIVERY", 0))).toBe("Entrega grátis");
    expect(benefitValue(c("GIFT", 0))).toBe("Brinde");
  });
  it("a compra mínima nunca fica escondida", () => {
    expect(benefitRule(c("PERCENT", 5))).toBeNull();
    expect(benefitRule(c("PERCENT", 5, null, true))).toBe("na primeira compra");
    expect(flat(benefitRule(c("GIFT", 0, 12000)))).toBe("acima de R$ 120");
    expect(flat(benefitRule(c("FREE_DELIVERY", 0, 5000, true)))).toBe("na 1ª compra, acima de R$ 50");
  });
  it("linha inteira", () => {
    expect(benefitLine(c("PERCENT", 5, null, true))).toBe("5% OFF na primeira compra");
    expect(benefitLine(c("PERCENT", 10))).toBe("10% OFF");
  });
});
