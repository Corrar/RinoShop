/** Etiqueta da loja sobre a foto do item: loja verificada leva o selo ao lado do nome, as outras não. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));

const { SheetHero } = await import("@/components/site/store/sheet-top");

const pill = (verified: boolean) => {
  Object.assign(ctx, {
    store: { name: "Loja da Praça", kind: "food", verified, ratingAvg: null, ratingCount: 0, brandColor: "#c8371f", logoUrl: null, deliveryZones: [], deliveryFee: 300, deliveryAvailable: true, pickupAvailable: true, deliveryTimeMin: null, deliveryTimeMax: null },
    closeProduct: vi.fn(), mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: 300, feeRange: { min: 300, max: 300 },
  });
  const product = { name: "Batata", imageUrl: null, emoji: "🥔" } as MenuProduct;
  const html = renderToStaticMarkup(createElement(SheetHero, { product, artRef: { current: null }, pillRef: { current: null } }));
  return html.slice(html.indexOf("<button"));
};

it("loja verificada mostra o selo na etiqueta, e o leitor de tela diz", () => {
  expect(pill(true)).toMatch(/Loja da Praça<\/span><svg[^>]*aria-label="Loja verificada"/);
});
it("loja sem verificação não mostra", () => {
  expect(pill(false)).toContain("Loja da Praça");
  expect(pill(false)).not.toContain("Loja verificada");
});
