import { describe, expect, it } from "vitest";
import { cutPrice, priceLock } from "@/lib/piece-agent/cut";
import { CUTS } from "@/lib/piece-agent/types";

describe("cutPrice", () => {
  it("abaixo de R$ 200 termina em ,90", () => {
    expect(cutPrice(10_000, 10)).toBe(8_990);
    expect(cutPrice(10_000, 20)).toBe(7_990);
    expect(cutPrice(8_990, 10)).toBe(8_090);
    expect(cutPrice(7_990, 30)).toBe(5_590);
    expect(cutPrice(1_000, 10)).toBe(890);
    // o preço de antes passa de R$ 200, o novo não
    expect(cutPrice(21_990, 20)).toBe(17_590);
  });

  it("de R$ 200 para cima termina em 9,90 ou 0,00", () => {
    expect(cutPrice(30_000, 10)).toBe(27_000);
    expect(cutPrice(29_990, 20)).toBe(23_990);
    expect(cutPrice(34_900, 10)).toBe(31_000);
    expect(cutPrice(89_990, 30)).toBe(62_990);
  });

  it("quando o preço de vitrine fica longe demais, arredonda para 10 centavos", () => {
    expect(cutPrice(900, 20)).toBe(720);
    expect(cutPrice(500, 10)).toBe(450);
    expect(cutPrice(250, 20)).toBe(200);
    // de R$ 200 para cima uma dezena sempre serve
    expect(cutPrice(24_500, 10)).toBe(22_000);
  });

  it("nunca abaixo de R$ 1", () => {
    expect(cutPrice(120, 30)).toBe(100);
    expect(cutPrice(101, 10)).toBe(100);
    // não há desconto que caiba: o preço volta igual, e quem chama recusa
    expect(cutPrice(100, 10)).toBe(100);
    expect(cutPrice(50, 30)).toBe(50);
  });

  it("em qualquer preço: menor que o preço, a até 3 pontos do desconto exato e com final de vitrine ou de 10 centavos", () => {
    for (let price = 101; price < 150_000; price += price < 5_000 ? 1 : 37)
      for (const pct of CUTS) {
        const cut = cutPrice(price, pct);
        const exact = (price * (100 - pct)) / 100;
        expect(Number.isInteger(cut) && cut < price && cut >= 100, `${price} -${pct}%`).toBe(true);
        if (cut > 100) expect(Math.abs(cut - exact), `${price} -${pct}%`).toBeLessThanOrEqual(Math.max(price * 0.03, 5));
        if (cut < price - 1) expect(cut % 10, `${price} -${pct}%`).toBe(0);
      }
  });
});

describe("priceLock", () => {
  const group = (over: object, price = 0) => ({ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 0 }, { id: "gg", name: "GG", price }], ...over });
  it("preço fechado passa, mesmo com tamanho, cor e embrulho pago", () => {
    expect(priceLock({ priceType: "FIXED", options: [] })).toBeNull();
    expect(priceLock({ options: [group({ axis: "size" }), group({ id: "e", name: "Embrulho", min: 0 }, 500)] })).toBeNull();
  });
  it("os outros jeitos de cobrar mandam abrir a peça", () => {
    const refused = [
      { priceType: "FROM" },
      { priceType: "QUOTE" },
      { comboItems: [{ productId: "x", qty: 2 }] },
      { measure: { unit: "m", min: 1, step: 1 } },
      { options: [group({ axis: "size" }, 1_000)] },
      { options: [group({ role: "pack" }, 1_000)] },
    ].map(priceLock);
    for (const why of refused) expect(why).toMatch(/Abra a peça/);
    expect(new Set(refused).size).toBe(5);
  });
});
