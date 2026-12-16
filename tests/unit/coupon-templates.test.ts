import { describe, expect, it } from "vitest";
import { COUPON_TEMPLATES, newCouponBase } from "@/components/painel/coupon-utils";

describe("modelos de cupom do painel", () => {
  it("o modelo Boas-vindas liga a regra de primeiro pedido (a promessa do título vale de verdade)", () => {
    const t = COUPON_TEMPLATES.find((x) => x.key === "boas-vindas");
    expect(t?.coupon.firstOrderOnly).toBe(true);
    expect(t?.coupon.title).toMatch(/primeira compra/i);
  });

  it("abrir o formulário pelo modelo Boas-vindas já vem com a regra ligada", () => {
    const base = newCouponBase(COUPON_TEMPLATES.find((x) => x.key === "boas-vindas"));
    expect(base.firstOrderOnly).toBe(true);
    expect(base.oncePerCustomer).toBe(true);
    expect(base.code).toBe("BEMVINDO10");
  });

  it("cupom do zero, ou por outro modelo, abre sem a regra de primeiro pedido", () => {
    expect(newCouponBase().firstOrderOnly).toBe(false);
    expect(newCouponBase(COUPON_TEMPLATES.find((x) => x.key !== "boas-vindas")).firstOrderOnly).toBe(false);
  });

  it("os outros modelos não prendem o cupom ao primeiro pedido", () => {
    for (const t of COUPON_TEMPLATES.filter((x) => x.key !== "boas-vindas")) expect(t.coupon.firstOrderOnly ?? false).toBe(false);
  });
});
