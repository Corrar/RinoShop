/** Botão da ficha: a folha ainda está fechando quando vem o segundo toque, e ele não pode pôr (nem somar) de novo. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { addLine, resolveLines, type StoredLine } from "@/lib/cart";
import type { MenuProduct } from "@/components/site/store/types";

type Props = { onClick?: () => void; className?: string; children?: unknown };
const { buttons, ctx } = vi.hoisted(() => ({ buttons: [] as { onClick?: () => void; "aria-label"?: string; children?: unknown }[], ctx: {} as Record<string, unknown> }));
// sem navegador no teste: guarda o que cada <button> recebeu, para tocar nele
const spy = async (orig: () => Promise<Record<string, unknown>>) => {
  const real = await orig();
  const wrap = (fn: unknown) => (type: unknown, props: Props, ...rest: unknown[]) => {
    if (type === "button") buttons.push(props);
    return (fn as (...a: unknown[]) => unknown)(type, props, ...rest);
  };
  return { ...real, ...Object.fromEntries(["jsx", "jsxs", "jsxDEV"].filter((k) => real[k]).map((k) => [k, wrap(real[k])])) };
};
vi.mock("react/jsx-runtime", (orig) => spy(orig as never));
vi.mock("react/jsx-dev-runtime", (orig) => spy(orig as never));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/cart/fly-to-cart", () => ({ flyToCart: vi.fn(), reducedMotion: () => true }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => createElement("div", null, children), SheetClose: () => null }));

const { ProductSheet } = await import("@/components/site/store/product-sheet");

const queijo: MenuProduct = {
  id: "q", name: "Queijo", description: "", price: 3000, promoPrice: null, priceType: "FIXED", measure: { unit: "kg", min: 1000, step: 500, weigh: true }, imageUrl: null, section: "", available: true,
  stock: null, leadTimeDays: null, featured: false, topRank: null, emoji: "🧀", options: [], combo: [], apart: 0, windows: [], offHours: false,
  durationMin: null, questions: [], asks: [], requiresPrescription: false,
};
const words = (x: unknown): string => (Array.isArray(x) ? x.map(words).join("") : typeof x === "string" ? x : x && typeof x === "object" && "props" in x ? words((x as { props: { children?: unknown } }).props.children) : "");
const open = (stored: StoredLine[] = [], editKey: string | null = null, add = vi.fn(() => true)) => {
  const all = new Map([[queijo.id, queijo]]);
  Object.assign(ctx, {
    productId: "q", productsById: all, closeProduct: vi.fn(), editKey, enabled: true, add, openInfo: vi.fn(), qtyByProduct: new Map(), toast: vi.fn(), saveEdit: vi.fn(), cart: { lines: stored }, lines: resolveLines(stored, all),
    store: { id: "s", name: "Loja", slug: "loja", kind: "food", acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, timeBooking: false, acceptsScheduled: false, whatsapp: null, tz: "America/Sao_Paulo", brandColor: "#c8371f", logoUrl: null, deliveryZones: [], deliveryAvailable: true, pickupAvailable: true },
    mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: null, feeRange: { min: null, max: null },
  });
  renderToStaticMarkup(createElement(ProductSheet));
  const main = buttons.filter((b) => /Adicionar|Salvar/.test(words(b.children))).at(-1);
  if (!main?.onClick) throw new Error("botão não encontrado");
  return main.onClick;
};
beforeEach(() => void (buttons.length = 0));

it("dois toques em Adicionar põem uma vez", () => {
  const tap = open();
  tap();
  tap();
  expect(ctx.add).toHaveBeenCalledTimes(1);
});
it("dois toques em Salvar salvam uma vez, com a medida junto", () => {
  const stored = addLine([], "q", 1, "", [], undefined, 2000, "kg");
  const tap = open(stored, stored[0].key);
  tap();
  tap();
  expect(ctx.saveEdit).toHaveBeenCalledTimes(1);
  expect(ctx.saveEdit).toHaveBeenCalledWith("q", expect.objectContaining({ amount: 2000, unit: "kg" }));
});
it("não entrou (sacola de outra loja, à espera da resposta): o próximo toque vale", () => {
  const tap = open([], null, vi.fn(() => false));
  tap();
  tap();
  expect(ctx.add).toHaveBeenCalledTimes(2);
});
