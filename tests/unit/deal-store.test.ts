/** Promoção do dia na página da loja e na sacola: cartão, etiqueta do item, o que falta, a linha do desconto e o cupom guardado. */
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeTotals, type CartCoupon, type CartLine } from "@/lib/cart";
import type { Deal } from "@/lib/deal";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? createElement("div", null, children) : null), SheetClose: () => null, SheetHeader: () => null }));

const { DealCards, DealHint } = await import("@/components/site/store/deal-card");
const { DealTag } = await import("@/components/site/store/product-bits");
const { bagHint, dealFor, dealProgress, dealTag, hoje, slotNote } = await import("@/components/site/store/deal-view");
const { TotalsList } = await import("@/components/site/cart/cart-ui");
const { CouponBlock } = await import("@/components/site/cart/checkout-fields");
const { ProductInfo } = await import("@/components/site/store/sheet-info");
const { StoreMenu } = await import("@/components/site/store/menu");

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, ...o,
});
const line = (qty = 1, o: Partial<CartLine> = {}) => ({ key: "k", productId: "p1", name: "Pizza de queijo", qty, unitPrice: 3500, listPrice: 3500, lineTotal: 3500 * qty, note: "", chosen: [], section: "Pizza", priceType: "FIXED", ...o }) as CartLine;
const product = (o: Partial<MenuProduct> = {}): MenuProduct => ({
  id: "p1", name: "Pizza de queijo", description: "", price: 3500, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "Pizza", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "🍕", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false, ...o,
});
const coupon = (o: Partial<CartCoupon> = {}): CartCoupon => ({ id: "c1", code: "DEZ", title: "", discountType: "FIXED", discountValue: 300, minOrder: null, oncePerCustomer: false, firstOrderOnly: false, ...o }) as CartCoupon;
const totalsOf = (lines: CartLine[], deals: Deal[], c: CartCoupon | null = null) => computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: c, deals });
const setPage = (o: { deals?: Deal[]; todayDeals?: Deal[]; laterDeals?: Deal[]; lines?: CartLine[]; products?: MenuProduct[]; coupon?: CartCoupon | null } = {}) => {
  const { lines = [], deals = [deal()], products = [product()] } = o;
  Object.assign(ctx, {
    deals, todayDeals: o.todayDeals ?? deals, laterDeals: o.laterDeals ?? [], lines, products, coupon: o.coupon ?? null, coupons: [], totals: totalsOf(lines, deals, o.coupon ?? null), enabled: true, qtyByProduct: new Map(), reward: { applied: false },
    openProduct: vi.fn(), store: { id: "s", name: "Cantina", slug: "cantina", kind: "food", school: false, acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, tz: "America/Sao_Paulo" },
  });
};
const html = <P extends object>(c: ComponentType<P>, props: P) => renderToStaticMarkup(createElement(c, props));
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

beforeEach(() => setPage());

describe("etiqueta do item", () => {
  it("curta, com a quantidade e o desconto", () => {
    expect(dealTag(deal())).toBe("Leve 2: R$ 5 OFF");
    expect(dealTag(deal({ each: true }))).toBe("A cada 2: R$ 5 OFF");
    expect(dealTag(deal({ minQty: 1, discountType: "PERCENT", discountValue: 20 }))).toBe("20% OFF na sacola");
    expect(dealTag(deal({ minQty: 1, each: true }))).toBe("R$ 5 OFF em cada");
  });
  it("só no que participa e vai para a sacola", () => {
    const all = deal({ sections: [], productIds: [] });
    expect(dealFor(product(), [deal()])?.id).toBe("d1");
    expect(dealFor(product({ section: "Bebidas" }), [deal()])).toBeNull();
    expect(dealFor(product({ course: {} as never }), [all])).toBeNull();
    expect(dealFor(product({ requiresPrescription: true }), [all])).toBeNull();
    expect(dealFor(product({ priceType: "QUOTE" }), [all])).toBeNull();
    expect(dealFor(product({ available: false }), [all])).toBeNull();
    expect(dealFor(product(), undefined)).toBeNull();
  });
  it("na lista: no item da seção, e em nenhum quando vale para a loja toda (o cartão já diz)", () => {
    setPage({ products: [product(), product({ id: "p2", name: "Suco", section: "Bebidas" })] });
    expect(text(html(StoreMenu, { title: "Cardápio" })).match(/Leve 2: R\$ 5 OFF/g)).toHaveLength(1);
    setPage({ deals: [deal({ sections: [] })] });
    expect(text(html(StoreMenu, { title: "Cardápio" }))).not.toContain("Leve 2");
  });
  it("na ficha do item", () => {
    const info = (p: MenuProduct) => text(html(ProductInfo, { product: p, titleId: "t", titleRef: { current: null }, timeText: null, offHours: false, inBag: null }));
    expect(info(product())).toContain("Leve 2: R$ 5 OFF");
    expect(info(product({ section: "Bebidas" }))).not.toContain("Leve 2");
  });
});

describe("cartão da promoção", () => {
  it("diz que é hoje, quando vale, o nome e a regra, sem falar em cupom", () => {
    const t = text(html(DealCards, {}));
    expect(t).toContain("Promoção do dia");
    expect(t).toContain("Hoje");
    expect(t).toContain("Toda segunda");
    expect(t).toContain("Leve 2 de Pizza e ganhe R$ 5 OFF");
    expect(t).toContain("Ver itens");
    expect(t.toLowerCase()).not.toContain("cupom");
  });
  it("só um dia: 'Só hoje', com o horário quando tem", () => {
    const one = { days: [], startDay: "2026-12-28", endDay: "2026-12-28" };
    expect(hoje(deal(one))).toEqual({ badge: "Só hoje", when: null });
    expect(hoje(deal({ ...one, from: "18:00", to: "20:00" }))).toEqual({ badge: "Só hoje", when: "Das 18:00 às 20:00" });
    expect(hoje(deal())).toEqual({ badge: "Hoje", when: "Toda segunda" });
  });
  it("ainda começa hoje: diz a hora e não promete desconto na sacola", () => {
    const d = deal({ from: "18:00", to: "20:00" });
    expect(hoje(d, true)).toEqual({ badge: "Hoje às 18:00", when: "Toda segunda" });
    expect(hoje(deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28", from: "18:00", to: "20:00" }), true)).toEqual({ badge: "Hoje às 18:00", when: null });
    setPage({ deals: [], laterDeals: [d], lines: [line(2)] });
    const t = text(html(DealCards, {}));
    expect(t).toContain("Hoje às 18:00");
    expect(t).not.toMatch(/Falta|aplicado|desconta mais/);
    // a etiqueta do item só entra quando o desconto já vale
    expect(text(html(StoreMenu, { title: "Cardápio" }))).not.toContain("Leve 2");
  });
  it("some sem promoção hoje ou sem item que participe", () => {
    for (const o of [{ deals: [] }, { products: [] }, { products: [product({ course: {} as never })] }, { products: [product({ available: false })] }]) {
      setPage(o);
      expect(html(DealCards, {})).toBe("");
    }
  });
  it("continua na página quando o dia marcado na sacola é outro", () => {
    setPage({ deals: [], todayDeals: [deal()] });
    expect(text(html(DealCards, {}))).toContain("Leve dois");
  });
  it("a arte abre inteira por um botão com nome", () => {
    setPage({ deals: [deal({ imageUrl: "/api/uploads/00000000-0000-4000-8000-000000000000.png" })] });
    expect(html(DealCards, {})).toContain('aria-label="Ver a arte de Leve dois"');
  });
  it("acompanha a sacola: falta 1, depois aplicado", () => {
    setPage({ lines: [line(1)] });
    expect(text(html(DealCards, {}))).toContain("Falta 1 para ganhar R$ 5 OFF");
    setPage({ lines: [line(2)] });
    expect(text(html(DealCards, {}))).toContain("Desconto aplicado na sacola");
  });
  it("atingiu a quantidade, mas vale outro desconto: diz qual", () => {
    const p = (o: Parameters<typeof setPage>[0]) => (setPage(o), dealProgress(deal(), ctx.lines as CartLine[], ctx.totals as never));
    expect(p({ lines: [line(2)], coupon: coupon({ discountValue: 900 }) })).toMatchObject({ state: "held", text: "Seu cupom desconta mais" });
    expect(p({ lines: [line(2)], deals: [deal(), deal({ id: "d2", discountValue: 900 })] })).toMatchObject({ state: "held", text: "Outra promoção de hoje desconta mais" });
    const totals = computeTotals({ lines: [line(2)], mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [deal()], reward: { rules: { rewardType: "FIXED", rewardAmount: 100, enabled: true, goal: 5 } as never, product: null } });
    expect(totals.rewardStatus).toBe("OK");
    expect(dealProgress(deal(), [line(2)], totals)).toMatchObject({ state: "held", text: "Não soma com o prêmio do cartão" });
    expect(dealProgress(deal(), [line(1)], totals).state).toBe("idle");
  });
});

describe("sacola", () => {
  it("linha própria do desconto da promoção", () => {
    const t = text(html(TotalsList, { totals: totalsOf([line(2)], [deal()]), mode: "PICKUP" as const }));
    expect(t).toContain("Promoção: Leve dois −R$ 5,00");
    expect(t).toContain("Total R$ 65,00");
  });
  it("o que falta, só enquanto nada desconta", () => {
    setPage({ lines: [line(1)] });
    expect(text(html(DealHint, {}))).toBe("Falta 1 de Pizza para ganhar R$ 5 OFF");
    setPage({ lines: [line(2)] });
    expect(html(DealHint, {})).toBe("");
    // na janela da sacola, o mesmo lugar confirma o desconto
    expect(text(html(DealHint, { confirm: true }))).toBe("Você economiza R$ 5,00 com Leve dois");
    expect(bagHint([deal()], [line(1)], totalsOf([line(1)], [deal()], coupon()))).toBeNull();
  });
  it("cupom guardado quando a promoção desconta mais", () => {
    setPage({ lines: [line(2)], coupon: coupon() });
    const t = text(html(CouponBlock, {}));
    expect(t).toContain("Não soma com a promoção de hoje. Fica guardado para outro pedido.");
    expect(t).not.toContain("Você aplicou este cupom");
    // cupom que nem valeria (só com conta) também não acusa nada: ele não vai no pedido
    ctx.totals = computeTotals({ lines: [line(2)], mode: "PICKUP", deliveryFee: 0, coupon: coupon({ oncePerCustomer: true }), guest: true, deals: [deal()] });
    expect(text(html(CouponBlock, {}))).not.toContain("Entrar e usar o cupom");
  });
  it("dia marcado sem a promoção: explica quando ela vale", () => {
    const d = deal();
    expect(slotNote([d], [], [line(2)])).toBe("Leve dois vale toda segunda. Nesse dia o desconto não entra.");
    expect(slotNote([d], [], [line(1)])).toContain("vale toda segunda");
    expect(slotNote([deal({ from: "18:00", to: "20:00" })], [], [line(2)])).toBe("Leve dois vale toda segunda, das 18:00 às 20:00. Nesse horário o desconto não entra.");
    expect(slotNote([deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28" })], [], [line(2)])).toContain("vale só em 28/12");
    // continua valendo, nada na sacola participa, ou outra promoção entra no lugar: nada a explicar
    expect(slotNote([d], [d], [line(2)])).toBeNull();
    expect(slotNote([d], [], [line(2, { section: "Bebidas" })])).toBeNull();
    expect(slotNote([d], [deal({ id: "d2" })], [line(2)])).toBeNull();
  });
});

it("DealTag não desenha nada sem promoção", () => expect(html(DealTag, { deal: null })).toBe(""));

it("o valor do desconto não quebra no meio da linha", async () => {
  const { glue } = await import("@/components/site/store/deal-view");
  expect(glue("Leve 2 de Pizza e ganhe R$ 5 OFF")).toBe("Leve 2 de Pizza e ganhe R$\u00a05\u00a0OFF");
  expect(glue("20% OFF em Pizza")).toBe("20%\u00a0OFF em Pizza");
});
