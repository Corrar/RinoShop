/** "Ver sacola · loja fechada" só quando o horário da loja diz que ela está fechada. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NO_HOURS_LABEL } from "@/lib/hours";
import { CartBar } from "@/components/site/cart/cart-bar";

let store = { open: true, openLabel: "Aberto até 18:00" };
vi.mock("@/components/site/cart/cart-context", () => ({
  useStorePage: () => ({ enabled: true, totals: { count: 1, total: 1000, estimate: null }, openCart: () => undefined, store, cartOpen: false, lines: [{ priceType: "FIXED" }] }),
}));
const bar = (s: typeof store) => {
  store = s;
  return renderToStaticMarkup(createElement(CartBar));
};

describe("CartBar", () => {
  it("fechada pelo horário: avisa", () => {
    expect(bar({ open: false, openLabel: "Abre amanhã às 08:00" })).toContain("loja fechada");
  });
  it("aberta, ou sem horário informado (ela recebe pedidos): só 'Ver sacola'", () => {
    for (const s of [
      { open: true, openLabel: "Aberto até 18:00" },
      { open: false, openLabel: NO_HOURS_LABEL },
    ]) {
      const h = bar(s);
      expect(h).toContain("Ver sacola");
      expect(h).not.toContain("fechada");
    }
  });
});
