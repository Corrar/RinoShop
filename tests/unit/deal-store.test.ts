/** Promoção do dia na página da loja e na sacola: cartão, etiqueta do item, o que falta, a linha do desconto e o cupom guardado. */
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeTotals, type CartCoupon, type CartLine } from "@/lib/cart";
import { DEAL_PLAIN, type Deal } from "@/lib/deal";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? createElement("div", null, children) : null), SheetClose: () => null, SheetHeader: () => null }));

const { DealCards, DealHint } = await import("@/components/site/store/deal-card");
const { DealTag } = await import("@/components/site/store/product-bits");
const { bagHint, dealFor, dealPrice, dealProgress, dealTag, amanha, hoje, slotNote } = await import("@/components/site/store/deal-view");
const { TotalsList } = await import("@/components/site/cart/cart-ui");
const { CouponBlock } = await import("@/components/site/cart/checkout-fields");
const { ProductInfo } = await import("@/components/site/store/sheet-info");
const { StoreMenu } = await import("@/components/site/store/menu");

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o,
});
const line = (qty = 1, o: Partial<CartLine> = {}) => ({ key: "k", productId: "p1", name: "Pizza de queijo", qty, unitPrice: 3500, listPrice: 3500, lineTotal: 3500 * qty, note: "", chosen: [], section: "Pizza", priceType: "FIXED", ...o }) as CartLine;
const product = (o: Partial<MenuProduct> = {}): MenuProduct => ({
  id: "p1", name: "Pizza de queijo", description: "", price: 3500, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "Pizza", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "🍕", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false, ...o,
});
const coupon = (o: Partial<CartCoupon> = {}): CartCoupon => ({ id: "c1", code: "DEZ", title: "", discountType: "FIXED", discountValue: 300, minOrder: null, oncePerCustomer: false, firstOrderOnly: false, ...o }) as CartCoupon;
const totalsOf = (lines: CartLine[], deals: Deal[], c: CartCoupon | null = null) => computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: c, deals });
const setPage = (o: { deals?: Deal[]; todayDeals?: Deal[]; laterDeals?: Deal[]; tomorrowDeals?: Deal[]; lines?: CartLine[]; products?: MenuProduct[]; coupon?: CartCoupon | null } = {}) => {
  const { lines = [], deals = [deal()], products = [product()] } = o;
  Object.assign(ctx, {
    deals, todayDeals: o.todayDeals ?? deals, laterDeals: o.laterDeals ?? [], tomorrowDeals: o.tomorrowDeals ?? [], lines, products, coupon: o.coupon ?? null, coupons: [], totals: totalsOf(lines, deals, o.coupon ?? null), enabled: true, qtyByProduct: new Map(), reward: { applied: false },
    productsById: new Map(products.map((p) => [p.id, p])), mode: "PICKUP", add: vi.fn(), openProduct: vi.fn(), store: { id: "s", name: "Cantina", slug: "cantina", kind: "food", school: false, acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, tz: "America/Sao_Paulo" },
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
  it("tipos novos", () => {
    expect(dealTag(deal({ discountType: "PAY", minQty: 3, payQty: 2 }))).toBe("Leve 3, pague 2");
    expect(dealTag(deal({ discountType: "PRICE", discountValue: 7000 }))).toBe("2 por R$ 70");
    expect(dealTag(deal({ discountType: "PRICE", minQty: 1, discountValue: 2000 }))).toBe("Por R$ 20 na sacola");
    expect(dealTag(deal({ discountType: "DELIVERY", minQty: 1 }))).toBe("Entrega grátis");
    expect(dealTag(deal({ discountType: "DELIVERY" }))).toBe("Leve 2: entrega grátis");
  });
  it("item por peso não ganha etiqueta de leve e pague nem de preço especial", () => {
    const kilo = product({ measure: { unit: "kg", min: 1000, step: 500 } as never });
    expect(dealFor(kilo, [deal({ discountType: "PAY", minQty: 3, payQty: 2 })])).toBeNull();
    expect(dealFor(kilo, [deal({ discountType: "PRICE" })])).toBeNull();
    expect(dealFor(kilo, [deal()])?.id).toBe("d1");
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
  it("a de amanhã aparece depois da de hoje, sem prometer desconto agora", () => {
    const next = deal({ id: "d2", title: "Terça da casa", days: [2] });
    expect(amanha(next)).toEqual({ badge: "Amanhã", when: "Toda terça" });
    expect(amanha(deal({ days: [2], from: "18:00", to: "22:00" }))).toEqual({ badge: "Amanhã às 18:00", when: "Toda terça" });
    expect(amanha(deal({ days: [], startDay: "2026-12-29", endDay: "2026-12-29" }))).toEqual({ badge: "Só amanhã", when: null });
    setPage({ tomorrowDeals: [next], lines: [line(2)] });
    const both = text(html(DealCards, {}));
    expect(both).toMatch(/^Promoções .*Hoje Toda segunda Leve dois.*Amanhã Toda terça Terça da casa/);
    expect(both.match(/Desconto aplicado/g)).toHaveLength(1);
    setPage({ deals: [], tomorrowDeals: [next], lines: [line(2)] });
    const only = text(html(DealCards, {}));
    expect(only).toMatch(/^Promoção de amanhã .*Amanhã Toda terça/);
    expect(only).not.toMatch(/Falta|aplicado/);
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
    expect(text(html(DealHint, {}))).toContain("Falta 1 de Pizza para ganhar R$ 5 OFF");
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
  expect(glue("leve 1 suco 500 ml por R$ 2,99")).toBe("leve 1 suco 500\u00a0ml por R$\u00a02,99");
  expect(glue("Leve 2 legumes")).toBe("Leve 2 legumes");
});

describe("tipos novos na sacola", () => {
  const free = (o: Partial<Deal> = {}) => deal({ title: "Sexta sem taxa", discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [], ...o });
  const at = (deals: Deal[], lines: CartLine[], mode: "DELIVERY" | "PICKUP" | null = "DELIVERY") => computeTotals({ lines, mode, deliveryFee: 700, coupon: null, deals });
  it("entrega grátis: a taxa sai riscada com o nome da promoção, sem descontar duas vezes", () => {
    const totals = at([free()], [line()]);
    const t = text(html(TotalsList, { totals, mode: "DELIVERY" } as never));
    expect(t).toContain("Sexta sem taxa");
    expect(t).toContain("R$ 7,00 Grátis");
    expect(t).not.toContain("−R$");
    expect(dealProgress(free(), [line()], totals).state).toBe("applied");
  });
  it("falta valor para o mínimo", () => {
    const d = free({ minTotal: 4300 });
    expect(dealProgress(d, [line()], at([d], [line()]))).toMatchObject({ state: "missing", text: "Faltam R$ 8 para a entrega grátis" });
    expect(bagHint([d], [line()], at([d], [line()]))).toBe("Faltam R$ 8 para a entrega grátis");
    // quem vai retirar não tem taxa para tirar
    expect(bagHint([d], [line()], at([d], [line()], "PICKUP"))).toBeNull();
  });
  it("leve 3, pague 2: diz quantos faltam", () => {
    const d = deal({ discountType: "PAY", discountValue: 0, minQty: 3, payQty: 2 });
    expect(dealProgress(d, [line()], at([d], [line()]))).toMatchObject({ state: "missing", text: "Faltam 2 para levar 3 e pagar 2", have: 1, need: 3 });
  });
});

describe("pedido mínimo e textos dos tipos novos", () => {
  it("a etiqueta diz a partir de quanto", () => {
    expect(dealTag(deal({ minQty: 1, discountType: "PERCENT", discountValue: 20, minTotal: 5000 }))).toBe("20% OFF a partir de R$ 50");
    expect(dealTag(deal({ minTotal: 5000 }))).toBe("Leve 2: R$ 5 OFF a partir de R$ 50");
    expect(dealTag(deal({ discountType: "PAY", minQty: 3, payQty: 2, minTotal: 5000 }))).toBe("Leve 3, pague 2 a partir de R$ 50");
    expect(dealTag(deal({ discountType: "DELIVERY", minQty: 1, minTotal: 5000 }))).toBe("Entrega grátis a partir de R$ 50");
    expect(dealTag(deal({ discountType: "DELIVERY", minQty: 1 }), "service")).toBe("Deslocamento grátis");
  });
  it("valores não quebram no meio da linha", async () => {
    const { glue } = await import("@/components/site/store/deal-view");
    expect(glue("2 de Pizza por R$ 70 em pedidos a partir de R$ 50")).toBe("2 de Pizza por R$\u00a070 em pedidos a partir de R$\u00a050");
  });
  it("sem arte, nada de OFF onde não é desconto, e o detalhe que muda a conta aparece", () => {
    for (const [o, big] of [
      [{ discountType: "PAY", minQty: 3, payQty: 2 }, "Leve 3 pague 2"],
      [{ discountType: "PRICE", discountValue: 7000 }, "R$ 70 por 2 itens"],
      [{ discountType: "PRICE", minQty: 1, discountValue: 2000 }, "R$ 20 cada item"],
      [{ discountType: "DELIVERY", minQty: 1 }, "Entrega grátis"],
    ] as const) {
      setPage({ deals: [deal(o as Partial<Deal>)] });
      const t = text(html(DealCards, {}));
      expect(t).toContain(big);
      expect(t).not.toContain("OFF");
    }
    setPage({ deals: [deal({ discountType: "PAY", minQty: 3, payQty: 2 })] });
    expect(text(html(DealCards, {}))).toContain("A cada 3, o item de menor valor sai de graça.");
  });
});

describe("cada item por um preço", () => {
  const d = deal({ discountType: "PRICE", minQty: 1, discountValue: 2000 });
  const info = (p: MenuProduct) => text(html(ProductInfo, { product: p, titleId: "t", titleRef: { current: null }, timeText: null, offHours: false, inBag: null }));
  it("mostra de e por na lista e na ficha, como o preço promocional", () => {
    expect(dealPrice(product(), [d])).toMatchObject({ price: 3500, promoPrice: 2000 });
    setPage({ deals: [d] });
    expect(text(html(StoreMenu, { title: "Cardápio" }))).toContain("R$ 20,00 R$ 35,00");
    expect(info(product())).toContain("R$ 20,00 R$ 35,00");
    expect(info(product())).toContain("Preço de hoje");
  });
  it("na loja toda também (o preço muda em cada item)", () => {
    setPage({ deals: [{ ...d, sections: [] }] });
    expect(text(html(StoreMenu, { title: "Cardápio" }))).toContain("R$ 20,00 R$ 35,00");
  });
  it("com preço promocional da loja, o riscado é o preço cheio", () => {
    expect(dealPrice(product({ promoPrice: 3000 }), [d])).toMatchObject({ price: 3500, promoPrice: 2000 });
  });
  it("com tamanhos segue 'a partir de'", () => {
    const sized = product({ price: 0, options: [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "m", name: "Média", price: 3000 }, { id: "f", name: "Família", price: 5000 }] }] as never });
    expect(dealPrice(sized, [d])).toMatchObject({ price: 3000, promoPrice: 2000, priceType: "FROM" });
    // a menor já custa menos: o preço mostrado não muda, mas a maior ainda ganha
    const cheap = product({ price: 0, options: [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "m", name: "Pequena", price: 1500 }, { id: "f", name: "Família", price: 5000 }] }] as never });
    expect(dealPrice(cheap, [d])).toBeNull();
    expect(dealFor(cheap, [d])?.id).toBe("d1");
  });
  it("não promete quando ainda não começou, quando pede mínimo, em conjunto, ou quando o item já custa menos", () => {
    setPage({ deals: [], laterDeals: [d] });
    expect(text(html(StoreMenu, { title: "Cardápio" }))).not.toContain("R$ 20,00");
    expect(dealPrice(product(), [{ ...d, minTotal: 5000 }])).toBeNull();
    expect(dealPrice(product(), [{ ...d, minQty: 2 }])).toBeNull();
    expect(dealPrice(product({ price: 1500 }), [d])).toBeNull();
    expect(dealFor(product({ price: 1500 }), [d])).toBeNull();
    expect(dealPrice(product({ section: "Bebidas" }), [d])).toBeNull();
    expect(dealPrice(product({ measure: { unit: "kg", min: 1000, step: 500 } as never }), [d])).toBeNull();
  });
});

describe("hora de acabar", () => {
  it("no selo, quando termina hoje", () => {
    const d = deal({ from: "18:00", to: "22:00" });
    expect(hoje(d, false, "22:00")).toEqual({ badge: "Acaba às 22:00", when: "Toda segunda" });
    expect(hoje(deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28", from: "18:00", to: "22:00" }), false, "22:00")).toEqual({ badge: "Só hoje", when: "Acaba às 22:00" });
    expect(hoje(d)).toEqual({ badge: "Hoje", when: "Toda segunda, das 18:00 às 22:00" });
  });
});

describe("entrega grátis honesta", () => {
  const free = deal({ title: "Sexta sem taxa", discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
  const totals = (o: { mode?: "DELIVERY" | "PICKUP"; fee?: number | null; feePending?: boolean }) =>
    computeTotals({ lines: [line()], mode: o.mode ?? "DELIVERY", deliveryFee: o.fee === undefined ? 700 : o.fee, feePending: o.feePending, coupon: null, deals: [free] });
  const prog = (o: Parameters<typeof totals>[0], d = free) => dealProgress(d, [line()], totals(o), { mode: o.mode ?? "DELIVERY" });
  it("cartão: diz por que não entra", () => {
    expect(prog({ mode: "PICKUP" })).toMatchObject({ state: "held", text: "Vale só para entrega" });
    expect(prog({ mode: "PICKUP" }, { ...free, minTotal: 9900 })).toMatchObject({ state: "held", text: "Vale só para entrega" });
    expect(prog({ fee: null })).toMatchObject({ state: "held", text: "A taxa do seu bairro é combinada com a loja" });
    expect(prog({ fee: 0 })).toMatchObject({ state: "held", text: "A entrega no seu bairro já é grátis" });
    expect(prog({ fee: null, feePending: true })).toMatchObject({ state: "held", text: "Escolha o bairro na sacola para usar" });
    expect(prog({})).toMatchObject({ state: "applied", text: "Entrega grátis na sacola" });
    // nada na sacola: nada a dizer
    expect(dealProgress(free, [], computeTotals({ lines: [], mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [free] }), { mode: "PICKUP" }).state).toBe("idle");
  });
  it("sacola: sem bairro pede o bairro, a combinar avisa, retirada não fala nada", () => {
    const hint = (o: Parameters<typeof totals>[0]) => bagHint([free], [line()], totals(o), { mode: o.mode ?? "DELIVERY" });
    expect(hint({ fee: null, feePending: true })).toBe("Escolha o bairro para saber se a entrega sai grátis");
    expect(hint({ fee: null })).toBe("A taxa do seu bairro é combinada com a loja. Fale com ela sobre a entrega grátis.");
    expect(hint({ mode: "PICKUP" })).toBeNull();
    expect(hint({})).toBeNull();
  });
});

describe("itens que completam, na sacola", () => {
  const products = [product(), product({ id: "p2", name: "Pizza de milho" }), product({ id: "p3", name: "Pizza doce", options: [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [] }] as never })];
  it("junto da frase, com botão de pôr ou de escolher", () => {
    setPage({ lines: [line(1)], products });
    const h = html(DealHint, {});
    expect(text(h)).toContain("Falta 1 de Pizza para ganhar R$ 5 OFF");
    expect(h).toContain('aria-label="Pôr Pizza de milho na sacola"');
    expect(h).toContain('aria-label="Escolher Pizza doce"');
  });
  it("somem quando o desconto entra ou quando há cupom valendo", () => {
    setPage({ lines: [line(2)], products });
    expect(html(DealHint, { confirm: true })).not.toContain("Pôr ");
    setPage({ lines: [line(1)], products, coupon: coupon() });
    expect(html(DealHint, {})).toBe("");
  });
});
