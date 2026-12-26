/** A sacola espera o item "cair" para mudar o número; ao abrir a página não há item a caminho, e ela já mostra o certo. */
import { describe, expect, it } from "vitest";
import { landedValue } from "@/components/site/cart/use-cart-land";

describe("número da barra da sacola", () => {
  it("a página abriu com a sacola guardada: mostra o total certo na hora", () => {
    expect(landedValue(20970, 0, false)).toBe(20970);
  });
  it("item a caminho: o número espera ele chegar; item tirado desce na hora", () => {
    expect(landedValue(3, 2, true)).toBe(2);
    expect(landedValue(1, 2, true)).toBe(1);
  });
});
