/** A vitrine da loja de roupa na tela: Novidades, seções, tamanhos com unidade, filtro, etiqueta da promoção e a peça vendida. */
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeTotals } from "@/lib/cart";
import { DEAL_PLAIN, type Deal } from "@/lib/deal";
import { axisGroup } from "@/lib/variants";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/stock-alert-button", () => ({ StockAlertButton: () => createElement("i", null, "Avise-me quando voltar") }));
vi.mock("@/components/site/store/sheet", () => ({
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? createElement("div", null, children) : null),
  SheetHeader: ({ title }: { title: ReactNode }) => createElement("h2", null, title),
}));

const { StoreMenu } = await import("@/components/site/store/menu");
const { SoldPiece } = await import("@/components/site/store/fashion/sold-piece");

const NOW = Date.parse("2026-12-29T15:00:00Z");
const grid = (q: Record<string, number>) => {
  const names = Object.keys(q);
  const stock = names.reduce((n, k) => n + q[k], 0);
  return { options: [axisGroup("size", names.map((name) => ({ id: name.toLowerCase(), name })))], variants: names.map((n) => ({ s: n.toLowerCase(), c: "", q: q[n] })), stock, available: stock > 0 };
};
const piece = (id: string, o: Partial<MenuProduct> = {}): MenuProduct => ({
  id, name: id, description: "", price: 12000, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "Vestidos", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "👗", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false, createdAt: NOW - 60 * 86_400_000, ...o,
});
const setPage = (products: MenuProduct[], o: Record<string, unknown> = {}) =>
  Object.assign(ctx, {
    deals: [], todayDeals: [], lines: [], totals: computeTotals({ lines: [], mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [] }), products, enabled: true, qtyByProduct: new Map(), openProduct: vi.fn(), toast: vi.fn(),
    store: { id: "s", name: "Boutique da Praça", slug: "boutique", kind: "fashion", school: false, renderedAt: NOW }, ...o,
  });
const html = <P extends object>(c: ComponentType<P>, props: P) => renderToStaticMarkup(createElement(c, props));
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const menu = () => html(StoreMenu, { title: "Catálogo" });

beforeEach(() => setPage([]));

describe("catálogo da loja de roupa", () => {
  it("mostra nome, preço e só os tamanhos que têm unidade; a vendida não aparece nem conta", () => {
    setPage([piece("Vestido longo", grid({ P: 1, M: 0, G: 2 })), piece("Saia", { stock: 0 })]);
    const t = text(menu());
    expect(t).toContain("1 peça");
    expect(t).toContain("Vestido longo R$ 120,00 Tamanhos: P · G");
    expect(t).not.toContain("Saia");
  });
  it("promoção: preço novo e o cheio riscado", () => {
    setPage([piece("Vestido", { promoPrice: 9000 })]);
    expect(menu()).toMatch(/<s [^>]*>R\$\s120,00<\/s>/);
    expect(text(menu())).toContain("R$ 90,00 R$ 120,00");
  });
  it("Novidades vem antes das seções e ganha aba", () => {
    setPage([piece("Antiga"), piece("Nova", { createdAt: NOW - 86_400_000 })]);
    const h = menu();
    expect(h).toContain('href="#shelf-novidades"');
    expect(h.indexOf('id="shelf-novidades"')).toBeLessThan(h.indexOf('id="sec-vestidos"'));
  });
  it("filtro de tamanho só com dois ou mais tamanhos à venda", () => {
    setPage([piece("a", grid({ P: 1, M: 0 }))]);
    expect(menu()).not.toContain("Filtrar por tamanho");
    setPage([piece("a", grid({ G: 1, M: 0 })), piece("b", grid({ P: 1 }))]);
    const h = menu();
    expect([...h.matchAll(/aria-pressed="false"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["P", "G"]);
    // chips soltos: a palavra na frente, só contorno
    const from = h.indexOf("Filtrar por tamanho");
    const bar = h.slice(from, h.indexOf("</div>", from));
    expect(text(bar)).toMatch(/Tamanho P G$/);
    expect(bar).not.toContain("shadow-float");
  });
  it("sem foto: um desenho de linha, e o nome comprido inteiro na grade", () => {
    setPage([piece("Vestido midi florido com manga curta", { emoji: "👗" })]);
    const h = menu();
    expect(h).toContain("lucide-shirt");
    expect(h).toMatch(/line-clamp-2[^>]*>Vestido midi/);
  });
  it("a peça da promoção do dia leva a etiqueta", () => {
    const deal = { id: "d", title: "", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: ["Vestidos"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN } as Deal;
    setPage([piece("Vestido"), piece("Saia", { section: "Saias" })], { deals: [deal], todayDeals: [deal] });
    expect(text(menu()).match(/Leve 2: R\$ 5 OFF/g)).toHaveLength(1);
  });
  it("vendeu tudo: diz isso, sem catálogo vazio", () => {
    setPage([piece("Vestido", { stock: 0 })]);
    expect(text(menu())).toBe("Tudo vendido por enquanto As peças novas aparecem aqui.");
  });
  it("outra loja continua com a lista de sempre", () => {
    setPage([piece("Vestido", grid({ P: 1, M: 1 }))], { store: { id: "s", name: "Bazar", kind: "retail", acceptingOrders: true, open: true } });
    expect(menu()).toContain("size-[88px]");
    expect(menu()).not.toContain("Filtrar por tamanho");
  });
});

describe("link direto para peça vendida", () => {
  const sold = (p: MenuProduct | null, products: MenuProduct[]) => {
    setPage(products);
    return text(html(SoldPiece, { piece: p, open: true, onClose: () => {} }));
  };
  it("diz que foi vendida e mostra as parecidas", () => {
    const p = piece("Vestido longo", grid({ P: 0 }));
    const t = sold(p, [p, piece("Vestido curto"), piece("Outro", { stock: 0 })]);
    expect(t).toContain("Esta peça já foi vendida");
    expect(t).toContain("Vestido longo");
    expect(t).toContain("Vestido curto");
    expect(t).not.toContain("Outro");
    expect(t).not.toContain("Avise-me");
  });
  it("modelo com mais de um tamanho pode voltar: oferece o aviso", () => {
    const p = piece("Camiseta", grid({ P: 0, M: 0 }));
    expect(sold(p, [p])).toContain("Avise-me quando voltar");
  });
  it("peça que saiu da loja: a mesma tela, com as novas", () => {
    expect(sold(null, [piece("Saia")])).toBe("Esta peça já foi vendida Você pode gostar Saia R$ 120,00");
  });
});
