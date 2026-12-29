import { describe, expect, it, vi } from "vitest";
import { addLine, computeTotals, buildOrderMessage, dealFee, discountLabel, orderDeliveryText, orderDiscounts, resolveLines, type CartCoupon, type CartLine, type CartProduct } from "@/lib/cart";
import { DEAL_PLAIN, bestDeal, dealGap, dealGoal, dealHint, dealLive, dealLiveFor, dealMoment, dealNote, dealRule, dealSaves, dealTile, dealValue, dealWhen, inDeal, nextDealDay, parseDeal, type Deal } from "@/lib/deal";

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Segunda em dobro", description: "", imageUrl: null,
  days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o,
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
  it("atendimento por período: vale quando a faixa da promoção cruza a do período", () => {
    const before = at("2026-12-28T15:00:00");
    const live = (from: string, to: string, slot: string | null, now = before) => dealLiveFor(deal({ days: [2], from, to }), slot, now);
    const TUE = "2026-12-29";
    expect(live("08:00", "11:00", `${TUE}|MORNING`)).toBe(true);
    expect(live("08:00", "11:00", `${TUE}|EVENING`)).toBe(false);
    expect(live("08:00", "11:00", `${TUE}|ANY`)).toBe(true);
    expect(live("13:00", "18:00", `${TUE}|AFTERNOON`)).toBe(true);
    // acaba quando o outro começa: não cruza
    expect(live("13:00", "18:00", `${TUE}|EVENING`)).toBe(false);
    expect(live("10:00", "14:00", `${TUE}|EVENING`)).toBe(false);
    expect(live("10:00", "14:00", `${TUE}|AFTERNOON`)).toBe(true);
    // passa da meia-noite
    expect(live("18:00", "02:00", `${TUE}|EVENING`)).toBe(true);
    expect(live("18:00", "02:00", `${TUE}|MORNING`)).toBe(false);
    for (const period of ["MORNING", "AFTERNOON", "EVENING", "ANY"]) {
      expect(live("00:00", "00:00", `${TUE}|${period}`)).toBe(true);
      expect(live("00:00", "00:00", `2026-12-30|${period}`)).toBe(false);
    }
  });
  it("período de hoje: conta o período escolhido, só no que ainda resta dele", () => {
    const live = (from: string, to: string, period: string, time: string) => dealLiveFor(deal({ days: [2], from, to }), `2026-12-29|${period}`, at(`2026-12-29T${time}:00`));
    expect(live("08:00", "11:00", "EVENING", "09:00")).toBe(false);
    expect(live("08:00", "11:00", "MORNING", "07:00")).toBe(true);
    expect(live("13:00", "18:00", "AFTERNOON", "09:00")).toBe(true);
    expect(live("08:00", "11:00", "MORNING", "11:30")).toBe(false);
    expect(live("08:00", "11:00", "ANY", "19:00")).toBe(false);
  });
  it("hora marcada e pedido sem horário: como sempre", () => {
    const now = at("2026-12-29T09:00:00");
    const d = deal({ days: [2], from: "08:00", to: "11:00" });
    expect(dealLiveFor(d, null, now)).toBe(true);
    expect(dealLiveFor(d, "2027-01-05|10:00", now)).toBe(true);
    expect(dealLiveFor(d, "2027-01-05|11:00", now)).toBe(false);
  });
  it("hora marcada: a mesma conta do momento, nos dois fusos e de madrugada, sem passar pelo fuso a cada horário", () => {
    const now = at("2026-12-28T09:00:00");
    const hours = JSON.stringify({ "1": [["18:00", "02:00"]], "2": [["08:00", "12:00"]] });
    const deals = [deal(), deal({ from: "18:00", to: "01:00" }), deal({ days: [2], from: "08:00", to: "11:00" }), deal({ days: [], startDay: "2027-01-04", endDay: "2027-01-04" })];
    const slots = ["2027-01-04", "2027-01-05"].flatMap((day) => ["00:00", "00:59", "01:00", "01:59", "02:00", "08:00", "10:59", "11:00", "18:00", "23:59"].map((t) => `${day}|${t}`));
    for (const tz of ["America/Sao_Paulo", "America/Campo_Grande"] as const)
      for (const d of deals) for (const slot of slots) expect([slot, dealLiveFor(d, slot, now, tz, hours)]).toEqual([slot, dealLive(d, dealMoment(slot, now, tz), tz, hours)]);
    const clock = vi.spyOn(Intl, "DateTimeFormat");
    for (const slot of slots) dealLiveFor(deals[0], slot, now, undefined, hours);
    expect(clock).not.toHaveBeenCalled();
    clock.mockRestore();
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

const pay = (o: Partial<Deal> = {}) => deal({ discountType: "PAY", discountValue: 0, minQty: 3, payQty: 2, ...o });
const price = (o: Partial<Deal> = {}) => deal({ discountType: "PRICE", discountValue: 7000, ...o });
const free = (o: Partial<Deal> = {}) => deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [], ...o });
/** uma linha com `qty` unidades de `unit` centavos; `extras` = adicionais opcionais em cada uma, já dentro de `unit` */
const at1 = (unit: number, qty = 1, o: Partial<CartLine> = {}) => line({ unitPrice: unit, qty, lineTotal: unit * qty, productId: `p${unit}`, ...o });

describe("leve N, pague M", () => {
  it("a cada 3 a mais barata sai de graça; sobra não conta", () => {
    expect(dealSaves(pay(), [at1(1000, 2)])).toBe(0);
    expect(dealSaves(pay(), [at1(1000, 3)])).toBe(1000);
    expect(dealSaves(pay(), [at1(1000, 5)])).toBe(1000);
    expect(dealSaves(pay(), [at1(1000, 6)])).toBe(2000);
    expect(dealSaves(pay(), [at1(4000), at1(3000), at1(1000)])).toBe(1000);
    // 6 itens: dois conjuntos, cada um com o seu mais barato de graça
    expect(dealSaves(pay(), [at1(4000, 3), at1(1000, 2), at1(500)])).toBe(4500);
    // uma água a mais não troca a pizza grátis por uma água grátis
    expect(dealSaves(pay(), [at1(4000, 3), at1(500)])).toBe(4000);
    expect(dealSaves(pay({ minQty: 5, payQty: 3 }), [at1(1000, 5)])).toBe(2000);
  });
  it("adicional opcional não sai de graça, e item que só cobra o adicional não completa", () => {
    expect(dealSaves(pay(), [at1(1500, 3, { extras: 500 })])).toBe(1000);
    expect(dealSaves(pay(), [at1(3000, 2), at1(500, 1, { extras: 500 })])).toBe(0);
  });
  it("por peso não entra; de outra seção não conta", () => {
    const kilo = at1(5000, 1, { measure: { unit: "kg" } as never });
    expect(inDeal(pay(), kilo)).toBe(false);
    expect(inDeal(deal(), kilo)).toBe(true);
    expect(dealSaves(pay(), [at1(1000, 2), kilo])).toBe(0);
    expect(dealSaves(pay(), [at1(1000, 2), at1(900, 1, { section: "Bebidas" })])).toBe(0);
  });
  it("regra estragada não dá nada de graça", () => {
    for (const payQty of [null, 3, 4]) expect(dealSaves(pay({ payQty }), [at1(1000, 3)])).toBe(0);
  });
});

describe("N por R$ X", () => {
  it("2 por R$ 70: o conjunto paga o preço especial, e nunca mais do que pagaria", () => {
    expect(dealSaves(price(), [at1(4000)])).toBe(0);
    expect(dealSaves(price(), [at1(4000, 2)])).toBe(1000);
    expect(dealSaves(price(), [at1(4000, 3)])).toBe(1000);
    expect(dealSaves(price(), [at1(4000, 4)])).toBe(2000);
    expect(dealSaves(price(), [at1(3000, 2)])).toBe(0);
  });
  it("junta os itens do jeito melhor para o cliente", () => {
    // 60+50 por 70 (tira 40); 20+10 já sai mais barato e fica no preço dele
    expect(dealSaves(price(), [at1(1000), at1(6000), at1(2000), at1(5000)])).toBe(4000);
  });
  it("cada item por R$ 20", () => {
    expect(dealSaves(price({ minQty: 1, discountValue: 2000 }), [at1(2500, 2), at1(1500), at1(3000)])).toBe(2000);
  });
  it("adicional opcional é cobrado à parte; por peso não entra; preço zerado não dá tudo de graça", () => {
    expect(dealSaves(price(), [at1(4500, 2, { extras: 500 })])).toBe(1000);
    expect(dealSaves(price(), [at1(4000), at1(9000, 1, { measure: { unit: "kg" } as never })])).toBe(0);
    expect(dealSaves(price({ discountValue: 0 }), [at1(4000, 2)])).toBe(0);
  });
});

describe("adicionais na linha da sacola", () => {
  const pizza: CartProduct = {
    id: "p1", name: "Pizza", price: 3000, promoPrice: null, available: true, section: "Pizza",
    options: [
      { id: "tam", name: "Tamanho", min: 1, max: 1, choices: [{ id: "m", name: "Média", price: 0 }, { id: "g", name: "Grande", price: 2000 }] },
      { id: "mol", name: "Molhos", min: 1, max: 3, choices: [{ id: "a", name: "Alho", price: 100 }, { id: "b", name: "Barbecue", price: 300 }] },
      { id: "add", name: "Adicionais", min: 0, max: 2, choices: [{ id: "bacon", name: "Bacon", price: 500 }] },
    ],
  };
  const bag = (options: string[], qty = 1) => resolveLines(addLine([], "p1", qty, "", options), new Map([["p1", pizza]]));
  it("o tamanho faz o preço; o adicional opcional e o que passa do mínimo ficam à parte", () => {
    expect(bag(["g", "a"])[0]).toMatchObject({ unitPrice: 5100 });
    expect(bag(["g", "a"])[0].extras).toBeUndefined();
    expect(bag(["g", "a", "bacon"])[0]).toMatchObject({ unitPrice: 5600, extras: 500 });
    // um molho é obrigatório (o mais caro conta como do item); o segundo é a mais
    expect(bag(["g", "a", "b", "bacon"])[0]).toMatchObject({ unitPrice: 5900, extras: 600 });
  });
  it("na conta: cada pizza por R$ 40, com bacon, sai R$ 45", () => {
    const lines = bag(["g", "a", "bacon"], 2);
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [price({ minQty: 1, discountValue: 4000 })] });
    expect(t.total).toBe(2 * 4500);
  });
});

describe("entrega grátis", () => {
  const base = { lines: [line({ qty: 2 })], mode: "DELIVERY" as const, deliveryFee: 600, coupon: null, deals: [free()] };
  it("tira a taxa, sem mexer no preço dos itens, e diz que foi a promoção", () => {
    const t = computeTotals(base);
    expect(t).toMatchObject({ discount: 0, deliveryFee: 600, deliveryDiscount: 600, deliveryCharged: 0, total: 7000, deal: { id: "d1", discount: 600, delivery: true } });
    const text = buildOrderMessage({ storeName: "L", lines: base.lines, totals: t, mode: "DELIVERY", customer: { name: "A", address: "Rua A, 1" }, payment: "PIX" });
    expect(text).toContain("Taxa de entrega: grátis (promoção Segunda em dobro)");
    expect(text).not.toContain("Promoção Segunda em dobro: -");
    expect(text).not.toContain("undefined");
  });
  it("retirada, já grátis ou taxa a combinar: não faz nada", () => {
    expect(computeTotals({ ...base, mode: "PICKUP" })).toMatchObject({ deal: null, total: 7000 });
    expect(computeTotals({ ...base, deliveryFee: 0 })).toMatchObject({ deal: null, total: 7000 });
    expect(computeTotals({ ...base, deliveryFee: null })).toMatchObject({ deal: null, deliveryCharged: null });
  });
  it("compara em centavos com as outras promoções e com o cupom", () => {
    const off = deal({ id: "d2" });
    expect(computeTotals({ ...base, deals: [off, free()] }).deal).toMatchObject({ id: "d1" });
    expect(computeTotals({ ...base, deliveryFee: 400, deals: [free(), off] })).toMatchObject({ deal: { id: "d2" }, deliveryDiscount: 0, discount: 500, total: 6900 });
    const c = (discountValue: number) => ({ code: "A", title: "x", discountType: "FIXED", discountValue, minOrder: null }) as CartCoupon;
    expect(computeTotals({ ...base, coupon: c(500) })).toMatchObject({ deal: { id: "d1" }, heldCoupon: "A", discount: 0, deliveryDiscount: 600 });
    expect(computeTotals({ ...base, coupon: c(700) })).toMatchObject({ deal: null, discount: 700, deliveryDiscount: 0, deliveryCharged: 600 });
  });
  it("prêmio do cartão tira a promoção de entrega também", () => {
    const reward = { rules: { enabled: true, goal: 5, rewardType: "FIXED", rewardAmount: 200, rewardPercent: 0, maxDiscount: null, minOrder: null, rewardProductId: null }, product: null } as never;
    expect(computeTotals({ ...base, reward })).toMatchObject({ deal: null, deliveryDiscount: 0, deliveryCharged: 600 });
  });
  it("no pedido salvo: o desconto é da entrega, com o nome da promoção", () => {
    const o = { subtotal: 7000, discount: 600, deliveryCharged: 0, total: 7000 };
    expect(orderDiscounts(o)).toEqual({ items: 0, loyalty: 0, delivery: 600 });
    expect(orderDeliveryText({ ...o, dealTitle: "Sexta" }, 600, null)).toBe("grátis (promoção Sexta)");
    expect(orderDeliveryText(o, 600, "FRETE")).toBe("grátis (cupom FRETE)");
    expect(orderDeliveryText({ ...o, dealTitle: "Sexta" }, 0, null)).toBe("grátis");
  });
  it("a taxa que ela pode tirar: falta escolher é diferente de a combinar", () => {
    expect(dealFee({ mode: null, deliveryFee: 600 })).toBeUndefined();
    expect(dealFee({ mode: "PICKUP", deliveryFee: 600 })).toBe(0);
    expect(dealFee({ mode: "DELIVERY", deliveryFee: 600 })).toBe(600);
    expect(dealFee({ mode: "DELIVERY", deliveryFee: null })).toBeNull();
    expect(dealFee({ mode: "DELIVERY", deliveryFee: null, feePending: true })).toBeUndefined();
    expect(computeTotals({ ...base, mode: null }).dealFee).toBeUndefined();
    expect(computeTotals(base).dealFee).toBe(600);
  });
});

describe("pedido mínimo", () => {
  it("vale para qualquer tipo, contando a sacola toda antes do desconto", () => {
    const juice = at1(1000, 1, { section: "Bebidas" });
    const lines = [line({ qty: 2 })];
    for (const d of [deal(), pay({ minQty: 2, payQty: 1 }), price({ discountValue: 6000 }), free()]) {
      expect(dealSaves({ ...d, minTotal: 7100 }, lines, 600), d.discountType).toBe(0);
      expect(dealSaves({ ...d, minTotal: 7000 }, lines, 600), d.discountType).toBeGreaterThan(0);
      expect(dealSaves({ ...d, minTotal: 7100 }, [...lines, juice], 600), d.discountType).toBeGreaterThan(0);
    }
    expect(dealGap(deal({ minTotal: 7100 }), [line()])).toEqual({ items: 1, money: 3600 });
  });
});

describe("textos dos tipos novos", () => {
  it("regra e valor curto", () => {
    expect(dealRule(pay({ sections: ["Esfihas"] }))).toBe("Leve 3, pague 2 em Esfihas");
    expect(dealRule(pay({ sections: [] }))).toBe("Leve 3, pague 2 em qualquer item");
    expect(dealRule(pay({ sections: [], productIds: ["a"] }))).toBe("Leve 3, pague 2 nos itens da promoção");
    expect(dealRule(price())).toBe("2 de Pizza por R$ 70");
    expect(dealRule(price({ sections: [] }))).toBe("2 itens por R$ 70");
    expect(dealRule(price({ sections: [], productIds: ["a"] }))).toBe("2 itens da promoção por R$ 70");
    expect(dealRule(price({ minQty: 1, discountValue: 2000, sections: ["Lanches"] }))).toBe("Cada item de Lanches por R$ 20");
    expect(dealRule(price({ minQty: 1, discountValue: 1990, sections: [] }))).toBe("Cada item por R$ 19,90");
    expect(dealRule(price({ minQty: 1, discountValue: 2000, sections: [], productIds: ["a"] }))).toBe("Cada item da promoção por R$ 20");
    expect(dealRule(free())).toBe("Entrega grátis");
    expect(dealRule(free({ minTotal: 5000 }))).toBe("Entrega grátis em pedidos a partir de R$ 50");
    expect(dealRule(free({ minQty: 2, sections: ["Pizza"] }))).toBe("Leve 2 de Pizza e ganhe entrega grátis");
    expect(dealRule(free(), "service")).toBe("Deslocamento grátis");
    expect(dealRule(deal({ minTotal: 5000 }))).toBe("Leve 2 de Pizza e ganhe R$ 5 OFF em pedidos a partir de R$ 50");
    expect([pay(), price(), price({ minQty: 1 }), free()].map((d) => dealValue(d))).toEqual(["Leve 3, pague 2", "2 por R$ 70", "Por R$ 70", "Entrega grátis"]);
  });
  it("quanto falta", () => {
    const one = [line()];
    expect(dealHint([pay()], one)!.text).toBe("Faltam 2 de Pizza para levar 3 e pagar 2");
    expect(dealHint([price({ discountValue: 6000 })], one)!.text).toBe("Falta 1 de Pizza para levar 2 por R$ 60");
    expect(dealHint([free({ minTotal: 4300 })], one)).toMatchObject({ missing: 0, missingMoney: 800, text: "Faltam R$ 8 para a entrega grátis" });
    expect(dealHint([free({ minTotal: 4300 })], one, undefined, "service")!.text).toBe("Faltam R$ 8 para o deslocamento grátis");
    expect(dealHint([free({ minTotal: 3600 })], one)!.text).toBe("Falta R$ 1 para a entrega grátis");
    expect(dealHint([deal({ minTotal: 9000 })], one)!.text).toBe("Falta 1 de Pizza para ganhar R$ 5 OFF em pedidos a partir de R$ 90");
    expect(dealHint([deal({ minTotal: 9000 })], [line({ qty: 2 })])!.text).toBe("Faltam R$ 20 para ganhar R$ 5 OFF");
    expect(dealGoal(price({ minQty: 1, discountValue: 2000 }))).toBe("pagar R$ 20 em cada item");
  });
  it("não promete à toa", () => {
    // retirada, entrega já grátis ou taxa a combinar
    for (const fee of [0, null]) expect(dealHint([free({ minTotal: 9000 })], [line()], fee)).toBeNull();
    expect(dealHint([free({ minTotal: 9000 })], [line()], 600)).not.toBeNull();
    // duas de R$ 35 já custam R$ 70: "2 por R$ 70" não muda nada
    expect(dealHint([price()], [line()])).toBeNull();
    // entrega grátis sem nada faltando: só falta escolher entrega
    expect(dealHint([free()], [line()])).toBeNull();
  });
  it("com mais de uma, mostra a que pede gastar menos", () => {
    expect(dealHint([deal({ id: "a", minQty: 4 }), free({ id: "b", minTotal: 4000 })], [line()])!.deal.id).toBe("b");
    expect(dealHint([free({ id: "b", minTotal: 20000 }), deal({ id: "a" })], [line()])!.deal.id).toBe("a");
  });
  it("quadro sem foto", () => {
    expect([deal(), deal({ discountType: "PERCENT", discountValue: 20 }), pay(), price(), price({ minQty: 1 }), free()].map((d) => Object.values(dealTile(d)).join(" | "))).toEqual(["R$ 5 | OFF", "20% | OFF", "Leve 3 | pague 2", "R$ 70 | por 2 itens", "R$ 70 | cada item", "Entrega | grátis"]);
  });
  it("detalhe: o de menor valor sai de graça, adicionais à parte", () => {
    expect(dealNote(pay())).toBe("A cada 3, o item de menor valor sai de graça. Adicionais são cobrados à parte.");
    expect(dealNote(pay({ payQty: 1 }))).toMatch(/^A cada 3, os 2 itens de menor valor saem/);
    expect(dealNote(price())).toBe("Adicionais são cobrados à parte.");
    expect(dealNote(deal())).toBeNull();
    expect(dealNote(free())).toBeNull();
  });
});

it("parseDeal: tipos novos, limites e tipo desconhecido", () => {
  expect(parseDeal(pay())).toEqual(pay());
  expect(parseDeal(price({ minTotal: 5000 }))).toEqual(price({ minTotal: 5000 }));
  expect(parseDeal({ ...pay(), payQty: 3 }).payQty).toBeNull();
  expect(parseDeal({ ...deal(), payQty: 1 }).payQty).toBeNull();
  expect(parseDeal({ ...deal(), minTotal: -5 }).minTotal).toBe(0);
  // tipo de uma versão mais nova: não vira "R$ 70 OFF"
  expect(dealSaves(parseDeal({ ...deal(), discountType: "OUTRO", discountValue: 7000 }), [line({ qty: 2 })])).toBe(0);
});
