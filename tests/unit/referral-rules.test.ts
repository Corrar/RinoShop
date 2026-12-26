import { describe, expect, it } from "vitest";
import { REFERRAL_MONTH_MAX, referralCodeOf, referralCountText, referralHowText, referralMessage, referralValueText } from "@/lib/referral-rules";

describe("textos da indicação", () => {
  it("porcentagem e reais, com e sem mínimo", () => {
    expect(referralValueText({ discountType: "PERCENT", discountValue: 10, minOrder: null })).toBe("10%");
    expect(referralValueText({ discountType: "FIXED", discountValue: 500, minOrder: 2000 }).replace(/\s/g, " ")).toBe("R$ 5");
    const msg = referralMessage("Pastelaria", { discountType: "FIXED", discountValue: 500, minOrder: 2000 }, "https://x/indica/A").replace(/\s/g, " ");
    expect(msg).toContain("Oi! Pastelaria está no Vitraa: você ganha R$ 5 de desconto no primeiro pedido (pedido a partir de R$ 20,00).");
    expect(msg.endsWith("https://x/indica/A")).toBe(true);
  });
});

describe("código ditado ou copiado do papel", () => {
  it("minúscula e espaço em volta abrem o mesmo convite", () => {
    for (const raw of ["ABCD2345", "abcd2345", " ABCD2345 ", "Abcd2345"]) expect(referralCodeOf(raw)).toBe("ABCD2345");
  });
  it("o que não é código continua recusado, sem ir ao banco", () => {
    for (const raw of ["", "abc", "abcd-2345", "abcd23456", "../abcd2", "ábcd2345"]) expect(referralCodeOf(raw)).toBeNull();
  });
});

describe("cartão de quem indica", () => {
  const text = (s: string) => s.replace(/\u00a0/g, " ");
  it("diz quando o cupom chega e o limite do mês", () => {
    expect(text(referralHowText("Lanches da Ana", { discountType: "PERCENT", discountValue: 10, minOrder: 1500 }))).toBe(
      `Seu amigo usa no primeiro pedido em Lanches da Ana (pedido a partir de R$ 15,00). O seu cupom chega quando o pedido dele for concluído (até ${REFERRAL_MONTH_MAX} cupons a cada 30 dias).`,
    );
  });
  it("conta os cupons ganhos: amigo que pediu acima do limite não aparece como quem não pediu", () => {
    expect(referralCountText(1, 0)).toBe("1 amigo aceitou");
    expect(referralCountText(2, 1)).toBe("2 amigos aceitaram · 1 cupom ganho");
    expect(referralCountText(7, 5)).toBe("7 amigos aceitaram · 5 cupons ganhos");
  });
});
