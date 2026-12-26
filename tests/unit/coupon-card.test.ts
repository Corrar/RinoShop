import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CouponCardData } from "@/lib/queries/public";
import type { StoreCoupon } from "@/components/site/store/types";

/* Caso real: a loja escreve "válido de segunda a quinta, não cumulativo" e nenhum cliente via; e o cartão não dizia que o cupom pede conta */

const page = { coupons: [] as StoreCoupon[], coupon: null, enabled: true, totals: { count: 0 }, store: { id: "s", kind: "food", tz: "America/Sao_Paulo", loggedIn: false, source: "STORE" } };
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => page }));

const { CouponCard, CouponSpotlight } = await import("@/components/site/coupon-card");
const { CouponDetails, CouponStrip } = await import("@/components/site/store/coupon-strip");

const RULES = "Válido de segunda a quinta\nNão cumulativo";
const coupon = (over: Partial<CouponCardData> = {}): CouponCardData => ({
  id: "c",
  code: "DEZ",
  title: "10% OFF",
  description: "",
  discountType: "PERCENT",
  discountValue: 10,
  minOrder: null,
  oncePerCustomer: false,
  firstOrderOnly: false,
  endsAt: null,
  store: { id: "s", slug: "pizzaria", name: "Pizzaria", logoUrl: null, brandColor: "#ee4d38", state: "SP", kind: "food", category: { slug: "pizzarias", name: "Pizzarias", color: "#ee4d38", icon: "pizza" }, extraCategorySlug: null },
  ...over,
});
const html = <P extends object>(c: ComponentType<P>, props: P) => renderToStaticMarkup(createElement(c, props));
const text = (markup: string) => markup.replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ");

describe("regras escritas pela loja", () => {
  it.each([["cartão", CouponCard], ["destaque", CouponSpotlight]])("%s da página de cupons mostra o texto inteiro", (_name, C) => {
    expect(text(html(C, { coupon: coupon({ description: RULES }) }))).toContain("Válido de segunda a quinta · Não cumulativo");
  });

  it.each([["cartão", CouponCard], ["destaque", CouponSpotlight]])("%s sem regra não ganha linha vazia", (_name, C) => {
    const paragraphs = (description: string) => html(C, { coupon: coupon({ description }) }).split("<p").length;
    expect(paragraphs(" \n ")).toBe(paragraphs(""));
    expect(paragraphs(RULES)).toBe(paragraphs("") + 1);
  });

  it("na página da loja: no cartão do computador e na folha do celular", () => {
    const { store: _store, endsAt: _endsAt, ...c } = coupon({ description: RULES });
    const own = { ...c, endsAt: null } as StoreCoupon;
    page.coupons = [own];
    expect(text(html(CouponStrip, {}))).toContain("Válido de segunda a quinta · Não cumulativo");
    // na folha cabe o texto como a loja escreveu, com as linhas dela
    expect(text(html(CouponDetails, { c: own, titleId: "t", onClose: () => undefined }))).toContain(RULES);
  });
});

describe("quem pode usar o cupom", () => {
  it.each([["cartão", CouponCard], ["destaque", CouponSpotlight]])("%s avisa que precisa de conta antes de a pessoa copiar o código", (_name, C) => {
    const rules = (over: Partial<CouponCardData>) => text(html(C, { coupon: coupon(over) })).toLowerCase();
    expect(rules({ oncePerCustomer: true })).toContain("1 por cliente, com conta");
    // boas-vindas já diz que é uma vez só: falta dizer da conta
    expect(rules({ oncePerCustomer: true, firstOrderOnly: true })).toContain("primeiro pedido, com conta");
    expect(rules({ oncePerCustomer: true, firstOrderOnly: true })).not.toContain("1 por cliente");
    expect(rules({})).not.toContain("conta");
  });
});

describe("cupom sem taxa numa loja de serviço", () => {
  it.each([["cartão", CouponCard], ["destaque", CouponSpotlight]])("%s fala em deslocamento, e não em frete ou entrega", (_name, C) => {
    const free = coupon({ title: "Cupom", discountType: "FREE_DELIVERY", discountValue: 0 });
    const service = text(html(C, { coupon: { ...free, store: { ...free.store, kind: "service" } } })).toLowerCase();
    expect(service).toContain("deslocamento grátis");
    expect(service).toContain("na taxa de deslocamento");
    expect(service).not.toMatch(/frete|entrega/);
    expect(text(html(C, { coupon: free })).toLowerCase()).toContain("frete grátis");
  });
});
