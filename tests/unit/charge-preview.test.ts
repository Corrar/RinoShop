/** "Assim o cliente vê": a promoção escrita igual à do cardápio. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Preview } from "@/components/painel/charge/preview";
import type { ShownPrice } from "@/lib/price-type";

const see = (price: ShownPrice) =>
  renderToStaticMarkup(createElement(Preview, { name: "Tecido", line: "", image: "", emoji: "🧵", price, available: true, featured: false, duration: "" }))
    .replace(/\u00a0/g, " ")
    .replace(/<(?!\/?s\b)[^>]+>/g, "");

describe("promoção na prévia", () => {
  it("com preço por sabor risca a faixa antiga e não inventa porcentagem", () => {
    const html = see({ price: 2590, promoPrice: 1990, priceType: "FIXED", unit: "m", max: 3240 });
    expect(html).toContain("R$ 19,90 a R$ 32,40 o metro");
    expect(html).toMatch(/<s[^>]*>R\$ 25,90 a R\$ 38,40<\/s>/);
    expect(html).toContain("Promoção");
    expect(html).not.toContain("%");
  });
  it("preço único continua com o valor e a porcentagem", () => {
    const html = see({ price: 1000, promoPrice: 800, priceType: "FIXED" });
    expect(html).toMatch(/<s[^>]*>R\$ 10,00<\/s>/);
    expect(html).toContain("-20%");
  });
});
