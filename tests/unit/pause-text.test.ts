/** Pausa sem hora ("Até eu retomar"): a sacola e a página da loja não prometem quando ela volta. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ store: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({
  useStorePage: () => ({
    enabled: true,
    lines: [{ key: "a", productId: "p", qty: 1, chosen: [], priceType: "FIXED" }],
    totals: { count: 1, total: 1000, estimate: null },
    mode: "PICKUP",
    modes: ["PICKUP"],
    productsById: new Map(),
    feeRange: null,
    quoteFee: null,
    store: page.store,
  }),
}));
vi.mock("@/components/site/cart/cart-ui", async (original) => ({ ...(await original<object>()), CartLineRow: () => null, TotalsList: () => null }));
import { CartPanel } from "@/components/site/cart/cart-panel";
import { InfoPills } from "@/components/site/store/header-controls";

const render = (c: typeof CartPanel | typeof InfoPills, over: object) => {
  page.store = { name: "Loja", kind: "food", open: true, openLabel: "Aberto até 22:00", acceptingOrders: false, pausedLabel: null, whatsapp: null, deliveryZones: [], pickupAvailable: true, neighborhood: "Centro", ...over };
  return renderToStaticMarkup(h(c as typeof InfoPills)).replace(/<[^>]+>/g, "");
};

describe.each([
  ["sacola", CartPanel],
  ["página da loja", InfoPills],
] as const)("%s com os pedidos pausados", (_, c) => {
  it("com hora marcada, diz a hora", () => {
    const t = render(c, { pausedLabel: "volta às 14:40", whatsapp: "5518999990000" });
    expect(t).toContain("volta às 14:40");
    expect(t).not.toContain("WhatsApp");
  });
  it("sem hora, não promete volta e cita o WhatsApp só de quem tem", () => {
    const wa = render(c, { whatsapp: "5518999990000" });
    expect(wa).toContain("fale com a loja pelo WhatsApp");
    const none = render(c, {});
    expect(none).toContain("Pedidos pausados");
    expect(none).toMatch(/por enquanto/i);
    expect(none).not.toContain("WhatsApp");
    for (const t of [wa, none]) expect(t).not.toContain("em breve");
  });
});
