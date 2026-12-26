/** Loja que não recebe pedido pelo app não promete nada que dependa de pedido (selo, avaliação de quem comprou). */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { takesAppOrders } from "@/lib/app-orders";
import { StoreReviews } from "@/components/site/store/reviews";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const item = (requiresPrescription = false) => ({ requiresPrescription });

describe("a loja recebe pedido pelo app?", () => {
  it("só com um produto que possa ir para a sacola (remédio com receita nunca vai)", () => {
    expect(takesAppOrders([])).toBe(false);
    expect(takesAppOrders([item(true)])).toBe(false);
    expect(takesAppOrders([item(true), item()])).toBe(true);
  });
});

const reviews = (over: Partial<Parameters<typeof StoreReviews>[0]> = {}) =>
  renderToStaticMarkup(
    h(StoreReviews, { storeId: "s", ratingAvg: 0, ratingCount: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, reviews: [], userId: null, isOwner: false, target: null, loginHref: "/entrar", canOrder: false, ...over }),
  );

describe("avaliações da loja sem pedido pelo app", () => {
  it("não manda entrar com a conta do pedido nem promete nota a quem comprar", () => {
    for (const userId of [null, "u"]) {
      const html = reviews({ userId });
      expect(html).toContain("Ainda sem avaliações");
      expect(html).not.toContain("Quem comprar aqui");
      expect(html).not.toContain("Entrar para avaliar");
      expect(html).not.toContain("depois do seu pedido");
      expect(html).not.toContain("pelo Vitraa avalia");
    }
  });
  it("com o QR code do balcão, ensina o caminho que existe", () => {
    expect(reviews({ counterQr: true })).toContain("Aponte a câmera para o QR code de avaliação da loja.");
    expect(reviews({ counterQr: true, userId: "u" })).toContain("Aponte a câmera para o QR code de avaliação da loja.");
  });
  it("quem tem o que avaliar, a loja de serviço, o dono e a loja com pedidos seguem iguais", () => {
    expect(reviews({ userId: "u", target: { kind: "new", orderId: "o", number: 1, doneAt: new Date() } })).toContain("<form");
    expect(reviews({ open: true })).toContain("Entrar para avaliar");
    expect(reviews({ userId: "d", isOwner: true })).toContain("Esta é a sua loja");
    expect(reviews({ canOrder: true })).toContain("Entrar para avaliar");
    expect(reviews({ canOrder: true, userId: "u" })).toContain("Avalie depois do seu pedido");
  });
});
