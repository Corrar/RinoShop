/** "Perguntar sobre este item": a mensagem pronta e em que itens o botão aparece. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ITEM_ASK_REF, ORDER_WHATSAPP_REFS } from "@/lib/constants";
import { itemAskText, itemPath } from "@/lib/item-ask";
import type { MenuProduct } from "@/components/site/store/types";

let ctx: Record<string, unknown> = {};
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => createElement("div", null, children), SheetClose: () => null }));
vi.mock("@/components/site/report-button", () => ({ ReportButton: ({ label }: { label: string }) => createElement("button", null, label) }));
vi.mock("@/app/(site)/stock-alert-actions", () => ({ amIWatchingStock: null, stockAlertKey: null, unwatchStockAlert: null, watchStockAlert: null }));

const { ProductSheet } = await import("@/components/site/store/product-sheet");
const LABEL = "Perguntar sobre este item";

const item: MenuProduct = {
  id: "p1", name: "Coxinha", description: "", price: 800, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "", available: true,
  stock: null, leadTimeDays: null, featured: false, topRank: null, emoji: "🍗", options: [], combo: [], apart: 0, windows: [], offHours: false,
  durationMin: null, questions: [], asks: [], requiresPrescription: false,
};
function sheet({ product = {}, store = {}, enabled = true }: { product?: Partial<MenuProduct>; store?: object; enabled?: boolean } = {}) {
  ctx = {
    productId: "p1", productsById: new Map([["p1", { ...item, ...product }]]), closeProduct: vi.fn(), editKey: null, enabled, add: vi.fn(), openInfo: vi.fn(), qtyByProduct: new Map(), toast: vi.fn(), saveEdit: vi.fn(), cart: null, lines: [],
    store: { id: "s", name: "Bar do Zé", slug: "bar-do-ze", kind: "food", source: "DIRECT", acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, timeBooking: false, acceptsScheduled: false, whatsapp: "18999990000", tz: "America/Sao_Paulo", brandColor: "#c8371f", logoUrl: null, deliveryZones: [], deliveryAvailable: true, pickupAvailable: true, ...store },
    mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: null, feeRange: { min: null, max: null },
  };
  return renderToStaticMarkup(createElement(ProductSheet));
}

afterEach(() => vi.unstubAllGlobals());

describe("mensagem", () => {
  it("leva a loja, o item e o link dele", () => {
    const url = `https://vitraa.com.br${itemPath("bar-do-ze", "p1")}`;
    expect(url).toBe("https://vitraa.com.br/loja/bar-do-ze?produto=p1");
    expect(itemAskText("Coxinha", "Bar do Zé", url)).toBe(`Olá, Bar do Zé! Tenho uma pergunta sobre este item no Vitraa: Coxinha.\n\n${url}`);
  });
  it("o clique conta como contato, não como pedido", () => {
    expect(ORDER_WHATSAPP_REFS as readonly string[]).not.toContain(ITEM_ASK_REF);
  });
});

describe("na ficha do item", () => {
  it("abre o WhatsApp da loja com o item e o link, depois do conteúdo e antes da barra", () => {
    vi.stubGlobal("window", { location: { origin: "https://vitraa.com.br" } });
    const h = sheet();
    const href = h.match(new RegExp(`<a [^>]*href="([^"]+)"[^>]*>(?:(?!</a>).)*${LABEL}`))![1];
    expect(href).toMatch(/^https:\/\/wa\.me\/5518999990000\?text=/);
    const text = decodeURIComponent(href.split("text=")[1]);
    expect(text).toContain("Coxinha");
    expect(text).toContain("https://vitraa.com.br/loja/bar-do-ze?produto=p1");
    expect(h.indexOf(LABEL)).toBeLessThan(h.lastIndexOf("Adicionar"));
  });
  it("aparece também quando não dá para pedir", () => {
    expect(sheet({ product: { available: false } })).toContain(LABEL);
    expect(sheet({ product: { available: false, combo: [{ name: "Suco", qty: 1 }] } })).toContain(LABEL);
    expect(sheet({ product: { offHours: true } })).toContain(LABEL);
    expect(sheet({ store: { acceptingOrders: false } })).toContain(LABEL);
    expect(sheet({ enabled: false })).toContain(LABEL);
  });
  it("não aparece em loja sem WhatsApp nem em remédio com receita que já tem o botão da farmácia", () => {
    expect(sheet({ store: { whatsapp: null } })).not.toContain(LABEL);
    const rx = sheet({ product: { requiresPrescription: true } });
    expect(rx).not.toContain(LABEL);
    expect(rx).toContain("Falar com a farmácia");
    // esgotado, a barra vira "avise-me": o aviso manda chamar no WhatsApp, e precisa ter onde tocar
    expect(sheet({ product: { requiresPrescription: true, available: false } })).toContain(LABEL);
  });
});
