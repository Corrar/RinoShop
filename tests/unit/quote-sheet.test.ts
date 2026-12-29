/** Ficha do item sob orçamento: o que o cliente vê e em que ordem */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { choiceAsks } from "@/lib/choice-ask";
import { cleanAnswers, type ServiceQuestion } from "@/lib/service-questions";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => createElement("div", null, children), SheetClose: () => null }));
const { ProductSheet } = await import("@/components/site/store/product-sheet");

const q = (id: string, label: string, required = false): ServiceQuestion => ({ id, label, kind: "text", required });
const text = { name: "Fatias de bolo", description: "Bolos de vários sabores" };
const fatia: MenuProduct = {
  id: "f", ...text, price: 2300, promoPrice: null, priceType: "QUOTE", measure: null, imageUrl: null, section: "", available: true,
  stock: null, leadTimeDays: null, featured: false, topRank: null, emoji: "🎂", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null,
  questions: [q("a", "Qual é o tema?"), q("b", "Quantas unidades?"), q("c", "Para que dia?", true)],
  asks: choiceAsks({ ...text, options: [] }, "food"),
  requiresPrescription: false,
};
const render = (over: Partial<MenuProduct> = {}, kind = "food") => {
  const p = { ...fatia, ...over };
  Object.assign(ctx, {
    productId: "f", productsById: new Map([["f", p]]), closeProduct: vi.fn(), editKey: null, enabled: true, add: vi.fn(), openInfo: vi.fn(), qtyByProduct: new Map(), toast: vi.fn(), saveEdit: vi.fn(), cart: { lines: [] }, lines: [], todayDeals: [],
    store: { id: "s", name: "Loja", slug: "loja", kind, acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, timeBooking: false, acceptsScheduled: false, whatsapp: null, tz: "America/Sao_Paulo", brandColor: "#c8371f", logoUrl: null, deliveryZones: [], deliveryAvailable: true, pickupAvailable: true },
    mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: null, feeRange: { min: null, max: null },
  });
  return renderToStaticMarkup(createElement(ProductSheet));
};
const order = (html: string, ...words: string[]) => words.map((w) => html.indexOf(w));

describe("ficha do item sob orçamento", () => {
  it("obrigatórias primeiro, opcional fechada depois, e a quantidade só no contador", () => {
    const html = render();
    expect(html).not.toContain("Quantas unidades?");
    expect(html).toContain('aria-label="Quantidade"');
    const at = order(html, "Para que dia?", "Qual sabor?", "Qual é o tema?", "Alguma observação?");
    expect(at.every((x) => x > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(1);
    expect(html).toContain("Ex.: chocolate");
    expect(html).not.toContain("catupiry");
  });
  it("esconder a pergunta não trava o envio: o servidor aceita sem a resposta", () => {
    expect(cleanAnswers(fatia.questions, { c: "sábado" })).toMatchObject({ ok: true, answers: [{ q: "Para que dia?", a: "sábado" }] });
  });
  it("com referência, o número vem primeiro e diz o que é; sem ela, só sob orçamento", () => {
    const html = render();
    const at = order(html, "a partir de", "R$\u00a023,00", "Sob orçamento", "É uma referência:");
    expect(at.every((x) => x > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const none = render({ price: 0 });
    expect(none).toContain("Sob orçamento");
    expect(none).not.toContain("referência");
  });
  it("serviço não tem contador: a pergunta da quantidade fica", () => {
    expect(render({ asks: [] }, "service")).toContain("Quantas unidades?");
  });
});
