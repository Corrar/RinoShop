import { describe, expect, it } from "vitest";
import { couponHeadline, couponScope } from "@/lib/cart";
import { couponPillText, couponShort } from "@/components/site/bits";
import { benefitLine, benefitRule, benefitValue } from "@/lib/coupon-benefit";

const c = (discountType: string, discountValue: number, minOrder: number | null = null, firstOrderOnly = false) => ({ discountType, discountValue, minOrder, firstOrderOnly });
const flat = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;

describe("benefício do cupom", () => {
  it("valor", () => {
    expect(benefitValue(c("PERCENT", 5), "food")).toBe("5% OFF");
    expect(flat(benefitValue(c("FIXED", 800), "food"))).toBe("R$ 8 OFF");
    expect(flat(benefitValue(c("FIXED", 850), "food"))).toBe("R$ 8,50 OFF");
    expect(benefitValue(c("FREE_DELIVERY", 0), "food")).toBe("Entrega grátis");
    expect(benefitValue(c("GIFT", 0), "food")).toBe("Brinde");
  });
  it("serviço cobra deslocamento, e não entrega: o mesmo nome em todo lugar", () => {
    const free = c("FREE_DELIVERY", 0, 5000);
    expect(benefitValue(free, "service")).toBe("Deslocamento grátis");
    expect(flat(benefitLine(free, "service"))).toBe("Deslocamento grátis acima de R$ 50");
    expect([couponHeadline(free, "service"), couponHeadline(free, "retail")]).toEqual(["Deslocamento grátis", "Entrega grátis"]);
    expect([couponScope("FREE_DELIVERY", "service"), couponScope("FREE_DELIVERY", "retail")]).toEqual(["Na taxa de deslocamento", "Na taxa de entrega"]);
    expect([couponPillText(free, 1, "service"), couponPillText(free, 1, "food")]).toEqual(["Cupom de deslocamento grátis", "Cupom de entrega grátis"]);
    // selo pequeno do cartão da loja
    expect([couponShort("FREE_DELIVERY", 0, "service"), couponShort("FREE_DELIVERY", 0, "food")]).toEqual(["Taxa", "Frete"]);
  });
  it("a compra mínima nunca fica escondida", () => {
    expect(benefitRule(c("PERCENT", 5))).toBeNull();
    expect(benefitRule(c("PERCENT", 5, null, true))).toBe("na primeira compra");
    expect(flat(benefitRule(c("GIFT", 0, 12000)))).toBe("acima de R$ 120");
    expect(flat(benefitRule(c("FREE_DELIVERY", 0, 5000, true)))).toBe("na 1ª compra, acima de R$ 50");
  });
  it("linha inteira", () => {
    expect(benefitLine(c("PERCENT", 5, null, true), "food")).toBe("5% OFF na primeira compra");
    expect(benefitLine(c("PERCENT", 10), "food")).toBe("10% OFF");
  });
});
