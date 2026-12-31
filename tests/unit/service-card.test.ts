/** Serviço com foto na página da loja: as fotos em cima e, embaixo, o serviço e os detalhes. O resto segue na linha. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeTotals } from "@/lib/cart";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));

const { StoreMenu } = await import("@/components/site/store/menu");
const { isServiceCard } = await import("@/components/site/store/service-card");

const url = (n: number) => `/api/uploads/00000000-0000-4000-8000-00000000000${n}.webp`;
const [A, B, C] = [1, 2, 3].map(url);
const item = (id: string, o: Partial<MenuProduct> = {}): MenuProduct => ({
  id, name: `Serviço ${id}`, description: "", price: 4500, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: A, section: "Sobrancelha", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "✨", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: 45, questions: [], asks: [], requiresPrescription: false, ...o,
});
const setPage = (products: MenuProduct[], kind = "service", o: Record<string, unknown> = {}) =>
  Object.assign(ctx, {
    deals: [], todayDeals: [], lines: [], totals: computeTotals({ lines: [], mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [] }), products, enabled: true, qtyByProduct: new Map(), openProduct: vi.fn(), add: vi.fn(), toast: vi.fn(),
    store: { id: "s", name: "Estúdio da Praça", slug: "estudio", kind, school: false }, ...o,
  });
const html = () => renderToStaticMarkup(createElement(StoreMenu, { title: "Serviços" }));
const text = () => html().replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const cards = () => html().match(/data-service-card/g)?.length ?? 0;
beforeEach(() => setPage([]));

describe("quando vira cartão", () => {
  it("serviço com foto e duração, com várias fotos, ou sem preço fechado", () => {
    expect(isServiceCard(item("a"), "service")).toBe(true);
    expect(isServiceCard(item("a", { durationMin: null, photos: [{ url: B }] }), "service")).toBe(true);
    expect(isServiceCard(item("a", { durationMin: null, priceType: "FROM" }), "service")).toBe(true);
  });
  it("sem foto, produto comum, curso e as outras lojas ficam na linha", () => {
    expect(isServiceCard(item("a", { imageUrl: null }), "service")).toBe(false);
    expect(isServiceCard(item("a", { durationMin: null }), "service")).toBe(false);
    expect(isServiceCard(item("a", { course: {} as MenuProduct["course"] }), "service")).toBe(false);
    expect(isServiceCard(item("a"), "retail")).toBe(false);
  });
  it("na loja, cada um no seu lugar e com a mesma âncora", () => {
    setPage([item("a"), item("b", { imageUrl: null })]);
    expect(cards()).toBe(1);
    expect(html()).toContain('id="p-a"');
    expect(html()).toContain('id="p-b"');
    setPage([item("a")], "food");
    expect(cards()).toBe(0);
  });
});

describe("o cartão", () => {
  it("fotos na ordem, a principal primeiro, e quantas são para quem não vê", () => {
    setPage([item("a", { photos: [{ url: B }, { url: C }] })]);
    const h = html();
    const at = [A, B, C].map((u) => h.search(new RegExp(u.replaceAll("/", "(/|%2F)"))));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
    expect(text()).toContain("3 fotos");
  });
  it("uma foto só: sem pontinhos nem setas", () => {
    setPage([item("a")]);
    expect(html()).not.toContain("Próxima foto");
    expect(text()).not.toContain("1 foto");
  });
  it("embaixo: nome, duração, detalhes e preço", () => {
    setPage([item("a", { description: "Mapeamento do rosto\nHenna que combina com o fio" })]);
    const t = text();
    for (const s of ["Serviço a", "45 min", "Mapeamento do rosto", "Henna que combina com o fio", "R$ 45,00"]) expect(t).toContain(s);
    expect(t).not.toContain("desde");
  });
  it("a partir de, promoção e sob orçamento", () => {
    setPage([item("a", { priceType: "FROM" })]);
    expect(text()).toContain("desde R$ 45,00");
    setPage([item("a", { promoPrice: 3000 })]);
    expect(text()).toMatch(/de R\$ 45,00 por R\$ 30,00/);
    setPage([item("a", { priceType: "QUOTE", price: 0 })]);
    expect(text()).toContain("Sob orçamento");
  });
  it("esgotado pede aviso no lugar do preço; receita, encomenda e quantidade continuam à vista", () => {
    setPage([item("a", { available: false })]);
    expect(text()).toContain("Avise-me");
    expect(html()).toContain("Toque para pedir aviso quando voltar");
    expect(text()).not.toContain("R$");
    setPage([item("a", { leadTimeDays: 3, requiresPrescription: true })], "service", { qtyByProduct: new Map([["a", 2]]) });
    expect(text()).toContain("Encomenda");
    expect(text()).toContain("Com receita");
    expect(html()).toContain("2 na sacola");
  });
  it("sem o +, que em serviço só abriria a ficha", () => {
    setPage([item("a", { durationMin: null, photos: [{ url: B }] })]);
    expect(cards()).toBe(1);
    expect(html()).not.toContain("lucide-plus");
  });
  it("não põe botão dentro de botão", () => {
    setPage([item("a", { photos: [{ url: B }] })]);
    let open = 0;
    for (const [tag] of html().matchAll(/<\/?button\b/g)) {
      open += tag === "<button" ? 1 : -1;
      expect(open).toBeLessThan(2);
    }
  });
});
