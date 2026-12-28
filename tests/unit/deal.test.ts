import { describe, expect, it } from "vitest";
import { computeTotals, buildOrderMessage, discountLabel, type CartCoupon, type CartLine } from "@/lib/cart";
import { bestDeal, dealHint, dealLive, dealMoment, dealRule, dealSaves, dealWhen, inDeal, nextDealDay, parseDeal, type Deal } from "@/lib/deal";

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Segunda em dobro", description: "", imageUrl: null,
  days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, ...o,
});
const line = (o: Partial<CartLine> & { section?: string } = {}) =>
  ({ key: "k", productId: "p1", name: "Pizza", qty: 1, unitPrice: 3500, lineTotal: 3500 * (o.qty ?? 1), note: "", chosen: [], section: "Pizza", ...o }) as CartLine & { section?: string };
// 28/12/2026 é segunda. Horário de Brasília = UTC-3
const at = (s: string) => new Date(`${s}-03:00`);
const HOURS = JSON.stringify({ "0": [["18:30", "23:00"]], "1": [["18:30", "00:30"]] });

describe("quando vale", () => {
  it("toda segunda, o dia todo, no relógio da loja", () => {
    expect(dealLive(deal(), at("2026-12-28T00:00:00"))).toBe(true);
    expect(dealLive(deal(), at("2026-12-28T23:59:00"))).toBe(true);
    expect(dealLive(deal(), at("2026-12-27T23:59:00"))).toBe(false);
    expect(dealLive(deal(), at("2026-12-29T00:00:00"))).toBe(false);
    // 23:30 de Brasília ainda é segunda às 22:30 em MS; 00:30 de terça em Brasília também
    expect(dealLive(deal(), at("2026-12-29T00:30:00"), "America/Campo_Grande")).toBe(true);
  });
  it("a loja que passa da meia-noite termina o dia quando fecha", () => {
    expect(dealLive(deal(), at("2026-12-29T00:20:00"), undefined, HOURS)).toBe(true);
    expect(dealLive(deal(), at("2026-12-29T00:30:00"), undefined, HOURS)).toBe(false);
  });
  it("só um dia", () => {
    const d = deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28" });
    expect(dealLive(d, at("2026-12-28T12:00:00"))).toBe(true);
    expect(dealLive(d, at("2027-01-04T12:00:00"))).toBe(false);
    expect(dealLive(d, at("2026-12-29T00:10:00"), undefined, HOURS)).toBe(true);
  });
  it("com horário, inclusive passando da meia-noite", () => {
    const d = deal({ from: "18:00", to: "20:00" });
    expect(dealLive(d, at("2026-12-28T17:59:00"))).toBe(false);
    expect(dealLive(d, at("2026-12-28T18:00:00"))).toBe(true);
    expect(dealLive(d, at("2026-12-28T20:00:00"))).toBe(false);
    const n = deal({ from: "22:00", to: "02:00" });
    expect(dealLive(n, at("2026-12-29T01:00:00"))).toBe(true);
    expect(dealLive(n, at("2026-12-28T01:00:00"))).toBe(false);
  });
  it("pedido agendado vale pela hora marcada", () => {
    const now = at("2026-12-28T12:00:00");
    expect(dealLive(deal(), dealMoment("2026-12-29|19:00", now))).toBe(false);
    expect(dealLive(deal(), dealMoment("2026-12-28|19:00", now))).toBe(true);
    expect(dealLive(deal(), dealMoment("2026-12-29|MORNING", now))).toBe(false);
    expect(dealMoment(null, now)).toBe(now);
  });
  it("próximo dia da promoção", () => {
    expect(nextDealDay(deal(), at("2026-12-28T12:00:00"))).toBe("2026-12-28");
    expect(nextDealDay(deal(), at("2026-12-29T12:00:00"))).toBe("2027-01-04");
    expect(nextDealDay(deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28" }), at("2026-12-29T12:00:00"))).toBeNull();
  });
  it("toda segunda no almoço: passou a hora, ela volta na outra segunda (não terminou)", () => {
    const lunch = deal({ from: "11:00", to: "14:00" });
    expect(nextDealDay(lunch, at("2026-12-28T10:00:00"))).toBe("2026-12-28");
    expect(nextDealDay(lunch, at("2026-12-28T15:00:00"))).toBe("2027-01-04");
    expect(nextDealDay(deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28", from: "11:00", to: "14:00" }), at("2026-12-28T15:00:00"))).toBeNull();
  });
});

describe("quanto desconta", () => {
  it("2 da seção dão R$ 5; 1 não dá; de outra seção não conta", () => {
    expect(dealSaves(deal(), [line({ qty: 1 })])).toBe(0);
    expect(dealSaves(deal(), [line({ qty: 2 })])).toBe(500);
    expect(dealSaves(deal(), [line(), line({ productId: "p2" })])).toBe(500);
    expect(dealSaves(deal(), [line(), line({ productId: "p3", section: "Bebidas" })])).toBe(0);
    expect(dealSaves(deal(), [line({ qty: 1, section: " pizza " }), line()])).toBe(500);
  });
  it("uma vez por pedido, ou a cada 2", () => {
    expect(dealSaves(deal(), [line({ qty: 5 })])).toBe(500);
    expect(dealSaves(deal({ each: true }), [line({ qty: 5 })])).toBe(1000);
  });
  it("porcentagem só nos itens da promoção", () => {
    const d = deal({ discountType: "PERCENT", discountValue: 10, minQty: 1 });
    expect(dealSaves(d, [line({ qty: 2 }), line({ productId: "x", section: "Bebidas", lineTotal: 1000 })])).toBe(700);
  });
  it("nunca passa do valor dos itens", () => {
    expect(dealSaves(deal({ minQty: 1, discountValue: 9000 }), [line()])).toBe(3500);
  });
  it("produtos escolhidos, loja toda; sob orçamento não conta", () => {
    expect(inDeal(deal({ sections: [], productIds: ["p9"] }), line())).toBe(false);
    expect(inDeal(deal({ sections: [], productIds: ["p1"] }), line())).toBe(true);
    expect(inDeal(deal({ sections: [] }), line({ section: undefined }))).toBe(true);
    expect(inDeal(deal(), line({ priceType: "QUOTE" }))).toBe(false);
  });
  it("item grátis não completa a quantidade", () => {
    const free = line({ productId: "sache", name: "Sachê", section: undefined, unitPrice: 0, lineTotal: 0, qty: 3 });
    const d = deal({ sections: [] });
    expect(dealSaves(d, [line(), free])).toBe(0);
    expect(dealSaves(deal({ sections: [], each: true }), [line({ qty: 2 }), free])).toBe(500);
    expect(dealHint([d], [line(), free])!.missing).toBe(1);
    expect(dealHint([d], [free])).toBeNull();
  });
  it("com duas no mesmo dia vale a que desconta mais", () => {
    expect(bestDeal([deal(), deal({ id: "d2", discountValue: 800 })], [line({ qty: 2 })])).toMatchObject({ deal: { id: "d2" }, saves: 800 });
    expect(bestDeal([deal()], [line()])).toBeNull();
  });
});

describe("textos", () => {
  it("regra", () => {
    expect(dealRule(deal())).toBe("Leve 2 de Pizza e ganhe R$ 5 OFF");
    expect(dealRule(deal({ each: true }))).toBe("A cada 2 de Pizza, R$ 5 OFF");
    expect(dealRule(deal({ minQty: 1, discountType: "PERCENT", discountValue: 20 }))).toBe("20% OFF em Pizza");
    expect(dealRule(deal({ minQty: 1, sections: [] }))).toBe("R$ 5 OFF no pedido");
    expect(dealRule(deal({ minQty: 3, sections: [], productIds: ["a", "b"] }))).toBe("Leve 3 dos itens da promoção e ganhe R$ 5 OFF");
  });
  it("quando", () => {
    expect(dealWhen(deal())).toBe("Toda segunda");
    expect(dealWhen(deal({ days: [6] }))).toBe("Todo sábado");
    expect(dealWhen(deal({ days: [1, 3], from: "18:00", to: "20:00" }))).toBe("Segunda e quarta, das 18:00 às 20:00");
    expect(dealWhen(deal({ days: [0, 1, 2, 3, 4, 5, 6] }))).toBe("Todos os dias");
    expect(dealWhen(deal({ days: [], startDay: "2026-12-28", endDay: "2026-12-28" }))).toBe("Só em 28/12");
  });
  it("quanto falta", () => {
    expect(dealHint([deal()], [line()])).toMatchObject({ missing: 1, text: "Falta 1 de Pizza para ganhar R$ 5 OFF" });
    expect(dealHint([deal({ minQty: 3 })], [line()])!.text).toBe("Faltam 2 de Pizza para ganhar R$ 5 OFF");
    expect(dealHint([deal()], [])).toBeNull();
    expect(dealHint([deal()], [line({ qty: 2 })])).toBeNull();
  });
});

it("parseDeal: linha do banco quebrada não derruba a loja", () => {
  expect(parseDeal({ ...deal(), days: "x", sections: [1, "Pizza"], productIds: null })).toMatchObject({ days: [], sections: ["Pizza"], productIds: [] });
});

describe("na conta do pedido", () => {
  const coupon = (o: Partial<CartCoupon> = {}): CartCoupon => ({ code: "VOLTA5", title: "x", discountType: "FIXED", discountValue: 300, minOrder: null, ...o }) as CartCoupon;
  const base = { lines: [line({ qty: 2 })], mode: "DELIVERY" as const, deliveryFee: 600, coupon: null, deals: [deal()] };
  it("entra sozinha, sem cupom", () => {
    const t = computeTotals(base);
    expect(t).toMatchObject({ discount: 500, total: 7000 - 500 + 600, deal: { id: "d1", title: "Segunda em dobro", discount: 500 } });
  });
  it("não soma com cupom: vale o maior, e o cupom não é gasto", () => {
    expect(computeTotals({ ...base, coupon: coupon() })).toMatchObject({ discount: 500, coupon: null, heldCoupon: "VOLTA5", deal: { id: "d1" } });
    const t = computeTotals({ ...base, coupon: coupon({ discountValue: 900 }) });
    expect(t).toMatchObject({ discount: 900, deal: null, heldCoupon: null, coupon: { valid: true } });
    expect(computeTotals({ ...base, coupon: coupon({ discountType: "FREE_DELIVERY" }) })).toMatchObject({ deal: null, deliveryDiscount: 600 });
    expect(computeTotals({ ...base, coupon: coupon({ discountType: "GIFT" }) })).toMatchObject({ deal: null, coupon: { gift: "x" } });
  });
  it("cupom que ainda não vale: guarda o motivo de verdade (não é a promoção que desconta mais)", () => {
    const big = coupon({ discountValue: 2000, oncePerCustomer: true });
    expect(computeTotals({ ...base, coupon: big, guest: true })).toMatchObject({ deal: { id: "d1" }, coupon: null, heldCoupon: "VOLTA5", heldReason: expect.stringContaining("Entre na sua conta") });
    expect(computeTotals({ ...base, coupon: coupon() }).heldReason).toBeNull();
  });
  it("sem atingir a quantidade o cupom segue normal", () => {
    expect(computeTotals({ ...base, lines: [line()], coupon: coupon() })).toMatchObject({ discount: 300, deal: null });
  });
  it("com o prêmio do cartão valendo, a promoção não entra", () => {
    const reward = { rules: { enabled: true, goal: 5, rewardType: "FIXED", rewardAmount: 200, rewardPercent: 0, maxDiscount: null, minOrder: null, rewardProductId: null }, product: null } as never;
    expect(computeTotals({ ...base, reward })).toMatchObject({ loyaltyDiscount: 200, discount: 0, deal: null });
  });
  it("aparece na mensagem e com nome próprio nas telas do pedido", () => {
    const text = buildOrderMessage({ storeName: "L", lines: base.lines, totals: computeTotals(base), mode: "PICKUP", customer: { name: "A" }, payment: "PIX" });
    expect(text).toContain("Promoção Segunda em dobro: -R$ 5,00");
    expect(discountLabel({ dealTitle: "Segunda em dobro", couponCode: null })).toBe("Promoção: Segunda em dobro");
    expect(discountLabel({ dealTitle: null, couponCode: "A1" })).toBe("Desconto (A1)");
    expect(discountLabel({ dealTitle: null, couponCode: null })).toBe("Desconto");
  });
});
