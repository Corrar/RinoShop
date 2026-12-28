import { describe, expect, it } from "vitest";
import { changeBack, changeForProblem, isPayWay, payChangeOf, payChangeText } from "@/lib/door-payment-text";

describe("pagamento que muda na porta: textos", () => {
  it("a troca em uma frase", () => {
    expect([payChangeText("CASH", "PIX"), payChangeText("PIX", "CARD")]).toEqual(["de dinheiro para Pix", "de Pix para cartão"]);
  });
  it("troco com a regra do carrinho: sem troco ou igual ao total serve, menor não", () => {
    for (const ok of [null, undefined, 0, 5_000, 10_000]) expect(changeForProblem(ok, 5_000)).toBeNull();
    for (const bad of [4_999, -1, 50.5, Number.NaN, 10_000_01]) expect(changeForProblem(bad, 5_000)).toEqual(expect.any(String));
  });
  it("quanto levar de volta", () => {
    expect([changeBack(10_000, 5_250), changeBack(null, 5_000), changeBack(5_000, 5_000), changeBack(4_000, 5_000)]).toEqual([4_750, 0, 0, 0]);
  });
  it("forma desconhecida não vira troca", () => {
    const at = new Date("2027-02-07T21:20:00Z");
    expect(payChangeOf({ payFrom: "CASH", payChangedAt: at })).toEqual({ from: "CASH", at: at.toISOString() });
    expect([payChangeOf({ payFrom: null, payChangedAt: at }), payChangeOf({ payFrom: "X", payChangedAt: at }), payChangeOf({ payFrom: "PIX", payChangedAt: null }), isPayWay("toString")]).toEqual([null, null, null, false]);
  });
});
