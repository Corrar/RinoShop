import { describe, expect, it } from "vitest";
import { referralMessage, referralValueText } from "@/lib/referral-rules";

describe("textos da indicação", () => {
  it("porcentagem e reais, com e sem mínimo", () => {
    expect(referralValueText({ discountType: "PERCENT", discountValue: 10, minOrder: null })).toBe("10%");
    expect(referralValueText({ discountType: "FIXED", discountValue: 500, minOrder: 2000 }).replace(/\s/g, " ")).toBe("R$ 5");
    const msg = referralMessage("Pastelaria", { discountType: "FIXED", discountValue: 500, minOrder: 2000 }, "https://x/indica/A").replace(/\s/g, " ");
    expect(msg).toContain("R$ 5 de desconto no primeiro pedido na Pastelaria pelo Vitraa (pedido a partir de R$ 20,00).");
    expect(msg.endsWith("https://x/indica/A")).toBe(true);
  });
});
