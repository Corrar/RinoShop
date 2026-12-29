/** Compre e leve, faixas, teto e as condições de pagar e receber: a conta, o que falta e as frases. */
import { describe, expect, it } from "vitest";
import { buyItems, bagHint, dealFor, dealPrice, dealProgress, dealRole, dealStands, dealTag, giftItems, giftLines } from "@/components/site/store/deal-view";
import type { MenuProduct } from "@/components/site/store/types";
import { computeTotals, type CartCoupon, type CartLine } from "@/lib/cart";
import { DEAL_PLAIN, askText, bestDeal, buyPlan, commonName, dealGap, dealGoal, dealHasItems, dealHint, dealNames, dealNote, dealReach, dealRule, dealSaves, dealTile, dealValue, dealWorks, parseDeal, parseTiers, tierNow, type Deal, type DealLine } from "@/lib/deal";
import { dealPicks, pickPrice } from "@/lib/deal-picks";
import { dealBadge, todayDealText } from "@/lib/deal-today";

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Promo", description: "", imageUrl: null, days: [2], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Hambúrgueres"], productIds: [], minQty: 1, each: true, discountType: "BUY", discountValue: 299, payQty: null, minTotal: 0, ...DEAL_PLAIN, getSections: ["Sucos"], ...o,
});
const line = (section: string, unit: number, qty = 1, o: Partial<DealLine> = {}): DealLine => ({ productId: `${section}-${unit}`, section, qty, lineTotal: unit * qty, ...o });
const burger = (unit = 4000, qty = 1, o: Partial<DealLine> = {}) => line("Hambúrgueres", unit, qty, o);
const juice = (unit = 1000, qty = 1, o: Partial<DealLine> = {}) => line("Sucos", unit, qty, o);
const same = (o: Partial<Deal> = {}) => deal({ sections: ["Pizzas"], getSections: [], getKind: "PERCENT", discountValue: 50, ...o });
const pizza = (unit = 4000, qty = 1, o: Partial<DealLine> = {}) => line("Pizzas", unit, qty, o);

describe("compre e leve: outro item", () => {
  it("o suco sai por R$ 2,99 na compra do hambúrguer", () => {
    expect(dealSaves(deal(), [burger(), juice()])).toBe(701);
    expect(dealSaves(deal(), [burger()])).toBe(0);
    expect(dealSaves(deal(), [juice()])).toBe(0);
  });
  it("each: um por compra; uma vez por pedido quando desligado", () => {
    expect(dealSaves(deal(), [burger(4000, 2), juice(1000, 3)])).toBe(1402);
    expect(dealSaves(deal({ each: false }), [burger(4000, 2), juice(1000, 3)])).toBe(701);
    expect(dealSaves(deal({ minQty: 2 }), [burger(4000, 3), juice(1000, 3)])).toBe(701);
    expect(dealSaves(deal({ getQty: 2 }), [burger(), juice(1000, 3)])).toBe(1402);
  });
  it("várias linhas: a quantidade soma, e entram os de maior desconto", () => {
    expect(dealSaves(deal({ minQty: 2 }), [burger(3700), burger(4100), juice(900), juice(1200)])).toBe(901);
  });
  it("suco em duas seções da loja", () => {
    const d = deal({ getSections: ["Sucos", "Bebidas"] });
    expect(dealSaves(d, [burger(4000, 2), juice(), line("bebidas ", 1000)])).toBe(1402);
  });
  it("adicional opcional do que se leva é cobrado à parte, e o da compra não muda nada", () => {
    expect(dealSaves(deal(), [burger(4500, 1, { extras: 500 }), juice(1300, 1, { extras: 300 })])).toBe(701);
    expect(dealSaves(deal({ getKind: "FREE", discountValue: 0 }), [burger(), juice(1300, 1, { extras: 300 })])).toBe(1000);
  });
  it("item já mais barato que o preço da promoção não encarece", () => {
    expect(dealSaves(deal(), [burger(), juice(250)])).toBe(0);
    expect(dealSaves(deal(), [burger(), juice(299)])).toBe(0);
    expect(dealSaves(deal(), [burger(), juice(250), juice(1000)])).toBe(701);
  });
  it("brinde, % e R$", () => {
    const lines = [burger(), juice(999)];
    expect(dealSaves(deal({ getKind: "FREE", discountValue: 0 }), lines)).toBe(999);
    expect(dealSaves(deal({ getKind: "PERCENT", discountValue: 50 }), lines)).toBe(500);
    expect(dealSaves(deal({ getKind: "PERCENT", discountValue: 50, maxOff: 300 }), lines)).toBe(300);
    expect(dealSaves(deal({ getKind: "FIXED", discountValue: 200 }), lines)).toBe(200);
    expect(dealSaves(deal({ getKind: "FIXED", discountValue: 5000 }), lines)).toBe(999);
  });
  it("por peso e sob orçamento não são levados; item grátis não conta como compra", () => {
    expect(dealSaves(deal(), [burger(), juice(1000, 1, { measure: true })])).toBe(0);
    expect(dealSaves(deal(), [burger(), juice(0, 1, { priceType: "QUOTE" })])).toBe(0);
    expect(dealSaves(deal(), [burger(0), juice()])).toBe(0);
    expect(dealSaves(deal(), [burger(300, 1, { extras: 300 }), juice()])).toBe(0);
  });
  it("pedido mínimo", () => {
    expect(dealSaves(deal({ minTotal: 6000 }), [burger(), juice()])).toBe(0);
    expect(dealSaves(deal({ minTotal: 5000 }), [burger(), juice()])).toBe(701);
  });
});

describe("compre e leve: conjuntos que se cruzam", () => {
  it("2º item com 50%: o desconto vai no mais barato", () => {
    expect(dealSaves(same(), [pizza(5000), pizza(3000)])).toBe(1500);
    // a ordem em que entraram na sacola não muda nada
    expect(dealSaves(same(), [pizza(3000), pizza(5000)])).toBe(1500);
    expect(dealSaves(same(), [pizza(4000)])).toBe(0);
    expect(dealSaves(same(), [pizza(4000, 4)])).toBe(4000);
    expect(dealSaves(same({ each: false }), [pizza(4000, 4)])).toBe(2000);
  });
  it("a mesma unidade nunca é compra e presente", () => {
    const d = deal({ sections: [], getSections: ["Sucos"] });
    expect(dealSaves(d, [juice()])).toBe(0);
    expect(dealSaves(d, [juice(1000, 2)])).toBe(701);
    expect(dealSaves(d, [burger(), juice()])).toBe(701);
    expect(dealSaves(d, [burger(), juice(1000, 2)])).toBe(701);
    expect(dealSaves(d, [burger(4000, 2), juice(1000, 2)])).toBe(1402);
  });
  it("leve 2 de pizza e ganhe 1: três pizzas, a mais barata sai", () => {
    const d = same({ minQty: 2, getKind: "FREE", discountValue: 0 });
    expect(dealSaves(d, [pizza(5000), pizza(4000), pizza(3000)])).toBe(3000);
    expect(dealSaves(d, [pizza(5000), pizza(4000)])).toBe(0);
  });
  it("igual ao leve e pague quando é a mesma promoção", () => {
    const buy = same({ minQty: 2, getKind: "FREE", discountValue: 0 });
    const pay = deal({ sections: ["Pizzas"], getSections: [], discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0 });
    for (const units of [[5000, 4000, 3000], [5000, 4000, 3000, 500], [5000, 4000, 3000, 2000, 1000, 500], [100, 100, 100]]) {
      const lines = units.map((u) => pizza(u));
      expect(dealSaves(buy, lines)).toBe(dealSaves(pay, lines));
    }
  });
  it("diz em que linha está o desconto", () => {
    expect(buyPlan(deal(), [juice(), burger()])).toMatchObject({ saves: 701, taken: 1, open: 0, missingBuy: 0, gifts: [{ line: 0, qty: 1, off: 701 }] });
    expect(buyPlan(deal(), [burger(4000, 2), juice()])).toMatchObject({ taken: 1, open: 1 });
  });
  it("sorteio: nunca usa a mesma unidade duas vezes, nem passa do que foi comprado", () => {
    let seed = 11;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
    for (let i = 0; i < 5000; i++) {
      const d = deal({ sections: [[], ["A"], ["A", "B"]][rnd(3)], getSections: [["B"], ["A"], ["A", "C"], []][rnd(4)], minQty: 1 + rnd(3), getQty: 1 + rnd(3), each: rnd(2) === 1, discountValue: rnd(3000) + 1 });
      const lines = Array.from({ length: 1 + rnd(4) }, () => line(["A", "B", "C"][rnd(3)], 1 + rnd(5000), 1 + rnd(3)));
      const p = buyPlan(d, lines);
      const ctx = JSON.stringify({ d, lines, p });
      const taken = p.gifts.reduce((n, g) => n + g.qty, 0);
      const buyers = lines.reduce((n, l, k) => n + (!d.sections.length || d.sections.includes(l.section!) ? l.qty - (p.gifts.find((g) => g.line === k)?.qty ?? 0) : 0), 0);
      const sets = Math.floor(buyers / d.minQty);
      expect(taken, ctx).toBeLessThanOrEqual((d.each ? sets : Math.min(1, sets)) * d.getQty);
      expect(p.gifts.every((g) => g.qty <= lines[g.line].qty), ctx).toBe(true);
      expect(p.gifts.reduce((n, g) => n + g.off, 0), ctx).toBe(p.saves);
      expect(p.saves, ctx).toBe(dealSaves(d, lines));
    }
  });
});

describe("faixas e teto", () => {
  const qty = deal({ discountType: "TIERS", sections: [], getSections: [], each: false, discountValue: 0, tiers: [{ by: "QTY", from: 2, kind: "PERCENT", value: 10 }, { by: "QTY", from: 3, kind: "PERCENT", value: 15 }] });
  const money = { ...qty, tiers: [{ by: "MONEY" as const, from: 5000, kind: "FIXED" as const, value: 500 }, { by: "MONEY" as const, from: 10000, kind: "FIXED" as const, value: 1500 }] };
  it("vale a maior faixa alcançada", () => {
    expect([1, 2, 3, 9].map((n) => dealSaves(qty, [pizza(1000, n)]))).toEqual([0, 200, 450, 1350]);
    expect([4999, 5000, 9999, 10000].map((v) => dealSaves(money, [pizza(v)]))).toEqual([0, 500, 500, 1500]);
  });
  it("arredonda o centavo", () => expect(dealSaves(qty, [pizza(333, 2)])).toBe(67));
  it("teto: 20% até R$ 15", () => {
    const d = deal({ discountType: "PERCENT", sections: [], getSections: [], discountValue: 20, maxOff: 1500 });
    expect([5000, 7500, 20000].map((v) => dealSaves(d, [pizza(v)]))).toEqual([1000, 1500, 1500]);
    expect(dealSaves({ ...qty, maxOff: 300 }, [pizza(1000, 3)])).toBe(300);
  });
  it("diz quanto falta para a próxima, mesmo com uma valendo", () => {
    expect(dealHint([qty], [pizza()])).toMatchObject({ missing: 1, more: false, text: "Falta 1 item para ganhar 10% OFF" });
    expect(dealHint([qty], [pizza(4000, 2)])).toMatchObject({ missing: 1, more: true, text: "Falta 1 item para ganhar 15% OFF" });
    expect(dealHint([qty], [pizza(4000, 3)])).toBeNull();
    expect(dealHint([money], [pizza(4200)])!.text).toBe("Faltam R$ 8 para ganhar R$ 5 OFF");
    expect(dealHint([money], [pizza(8000)])).toMatchObject({ missingMoney: 2000, more: true, text: "Faltam R$ 20 para ganhar R$ 15 OFF" });
  });
  it("teto alcançado: não manda pôr mais", () => expect(dealHint([{ ...qty, maxOff: 500 }], [pizza(5000, 2)])).toBeNull());
  it("faixa estragada no banco não desconta", () => {
    expect(parseTiers([{ by: "QTY", from: 3, kind: "PERCENT", value: 15 }, { by: "QTY", from: 2, kind: "PERCENT", value: 10 }]).map((t) => t.from)).toEqual([2, 3]);
    for (const bad of [null, "x", [], [qty.tiers[0]], [qty.tiers[0], qty.tiers[0]], [qty.tiers[0], money.tiers[1]], [qty.tiers[0], { ...qty.tiers[1], value: 101 }], [qty.tiers[0], null], Array(5).fill(qty.tiers[0])]) expect(parseTiers(bad)).toEqual([]);
    expect(dealWorks(parseDeal({ ...qty, tiers: "x" }))).toBe(false);
    expect(tierNow(parseDeal({ ...qty, tiers: "x" }), [pizza(1000, 9)]).saves).toBe(0);
  });
});

describe("linha do banco", () => {
  it("campos novos limpos e só no tipo deles", () => {
    expect(parseDeal(deal())).toEqual(deal());
    expect(parseDeal({ ...deal(), getSections: "x", getProductIds: null, getQty: 99, payWith: ["PIX", "BOLETO"], receive: "MOTO", maxOff: 500 })).toMatchObject({ getSections: [], getProductIds: [], getQty: 5, payWith: ["PIX"], receive: "", maxOff: 0 });
    expect(parseDeal({ ...deal(), discountType: "FIXED", tiers: [1], getQty: 3 })).toMatchObject({ getSections: [], getQty: 1, tiers: [] });
  });
  it("jeito de levar desconhecido não desconta nada", () => {
    const d = parseDeal({ ...deal(), getKind: "SORTEIO" });
    expect(dealSaves(d, [burger(), juice()])).toBe(0);
    expect(dealWorks(d)).toBe(false);
  });
  it("tipo desconhecido não desconta nada", () => expect(dealSaves(parseDeal({ ...deal(), discountType: "SORTEIO" }), [burger(), juice()])).toBe(0));
});

describe("pagar e receber", () => {
  const pix = deal({ id: "pix", discountType: "PERCENT", sections: [], getSections: [], discountValue: 5, payWith: ["PIX"] });
  const pickup = deal({ id: "ret", discountType: "PERCENT", sections: [], getSections: [], discountValue: 10, receive: "PICKUP" });
  const lines = [{ ...pizza(10000), key: "a", chosen: [], note: "", name: "Pizza" }] as unknown as CartLine[];
  const totals = (o: Partial<Parameters<typeof computeTotals>[0]>) => computeTotals({ lines, mode: "DELIVERY", deliveryFee: 500, coupon: null, deals: [pix], ...o });
  const coupon = (discountValue: number): CartCoupon => ({ id: "c", code: "C", title: "", discountType: "PERCENT", discountValue, minOrder: null, oncePerCustomer: false, firstOrderOnly: false }) as CartCoupon;
  it("só desconta com a forma certa; sem escolha, só avisa", () => {
    expect(totals({ payment: "PIX" })).toMatchObject({ discount: 500, dealAsk: null });
    for (const payment of ["CARD", null, undefined] as const) {
      const t = totals({ payment });
      expect(t.discount).toBe(0);
      expect(t.dealAsk).toMatchObject({ saves: 500, asks: ["payment"] });
      expect(bagHint([pix], lines, t, { mode: "DELIVERY" })).toBe("Pague no Pix e ganhe 5% OFF");
      expect(dealProgress(pix, lines, t, { mode: "DELIVERY" })).toMatchObject({ state: "held", text: "Pague no Pix e ganhe 5% OFF" });
    }
  });
  it("retirada", () => {
    expect(totals({ deals: [pickup], mode: "PICKUP" }).discount).toBe(1000);
    const t = totals({ deals: [pickup] });
    expect(t.discount).toBe(0);
    expect(bagHint([pickup], lines, t, { mode: "DELIVERY" })).toBe("Retire na loja e ganhe 10% OFF");
  });
  it("as duas condições juntas", () => {
    const d = { ...pickup, payWith: ["PIX", "CASH"] as Deal["payWith"] };
    expect(dealRule(d)).toBe("10% OFF no Pix ou dinheiro e na retirada");
    expect(askText({ deal: d, saves: 1, asks: ["payment", "receive"] }, lines)).toBe("Retire na loja e pague no Pix ou dinheiro para ganhar 10% OFF");
  });
  it("com outra promoção já valendo, só acena com o que dá mais", () => {
    const small = deal({ id: "s", discountType: "FIXED", sections: [], getSections: [], discountValue: 300 });
    expect(totals({ deals: [pix, small] })).toMatchObject({ discount: 300, deal: { id: "s" }, dealAsk: { saves: 500 } });
    expect(totals({ deals: [pix, { ...small, discountValue: 900 }] }).dealAsk).toBeNull();
    expect(totals({ deals: [pix, { ...small, discountValue: 900 }], payment: "PIX" }).deal!.id).toBe("s");
  });
  it("cupom maior ganha, menor perde, e nunca somam", () => {
    expect(totals({ payment: "PIX", coupon: coupon(20) })).toMatchObject({ discount: 2000, deal: null });
    expect(totals({ payment: "PIX", coupon: coupon(2) })).toMatchObject({ discount: 500, deal: { id: "pix" } });
    // cupom valendo: a sacola não acena com o Pix
    const t = totals({ coupon: coupon(2) });
    expect(t.discount).toBe(200);
    expect(bagHint([pix], lines, t, { mode: "DELIVERY" })).toBeNull();
  });
  it("compra do outro já feita: levar o suco vem antes de falar do Pix", () => {
    const bag = [{ ...burger(), key: "a", chosen: [] }] as unknown as CartLine[];
    const t = totals({ lines: bag, deals: [deal(), pix] });
    expect(t.dealAsk).toMatchObject({ saves: 200 });
    expect(bagHint([deal(), pix], bag, t, { mode: "DELIVERY" })).toBe("Leve 1 de Sucos por R$ 2,99");
  });
  it("loja que não oferece mais o que ela pede", () => {
    const s = { payments: ["CARD"] as const, deliveryAvailable: true, pickupAvailable: false };
    expect(dealReach(pix, s)).toBe(false);
    expect(dealReach(pickup, s)).toBe(false);
    expect(dealReach(deal(), s)).toBe(true);
  });
  it("entrega grátis só na retirada não existe", () => expect(dealWorks(deal({ discountType: "DELIVERY", receive: "PICKUP" }))).toBe(false));
});

describe("entre promoções", () => {
  it("vale a que desconta mais", () => {
    const pct = deal({ id: "p", discountType: "PERCENT", sections: [], getSections: [], discountValue: 10 });
    expect(bestDeal([deal(), pct], [burger(), juice()])).toMatchObject({ deal: { id: "d1" }, saves: 701 });
    expect(bestDeal([deal(), pct], [burger(4000, 2), juice()])).toMatchObject({ deal: { id: "p" }, saves: 900 });
  });
});

describe("frases", () => {
  const names = dealNames([{ id: "u", name: "Suco de uva 500 ml" }, { id: "l", name: "Suco de laranja 500 ml" }, { id: "r", name: "Refrigerante lata" }]);
  it("regra", () => {
    expect(dealRule(deal())).toBe("Compre 1 de Hambúrgueres e leve 1 de Sucos por R$ 2,99");
    expect(dealRule(deal({ getSections: [], getProductIds: ["u", "l"] }), undefined, names)).toBe("Compre 1 de Hambúrgueres e leve 1 suco 500 ml por R$ 2,99");
    expect(dealRule(deal({ sections: ["Pizzas"], minQty: 2, getKind: "FREE", discountValue: 0, getSections: [], getProductIds: ["r"] }), undefined, names)).toBe("Leve 2 de Pizzas e ganhe 1 refrigerante lata");
    expect(dealRule(deal({ getSections: [], getProductIds: ["u"] }))).toBe("Compre 1 de Hambúrgueres e leve 1 item da lista por R$ 2,99");
    expect(dealRule(same())).toBe("2º item com 50% OFF em Pizzas");
    expect(dealRule(same({ sections: [] }))).toBe("2º item com 50% OFF");
    expect(dealRule(same({ getKind: "FREE", discountValue: 0, minQty: 2 }))).toBe("Leve 3, pague 2 em Pizzas");
    expect(dealRule(deal({ discountType: "PERCENT", sections: [], getSections: [], discountValue: 10, maxOff: 1500 }))).toBe("10% OFF até R$ 15 no pedido");
    expect(dealRule(deal({ discountType: "PERCENT", sections: [], getSections: [], discountValue: 5, payWith: ["PIX"] }))).toBe("5% OFF no Pix");
    expect(dealRule(deal({ receive: "PICKUP", minTotal: 5000 }))).toBe("Compre 1 de Hambúrgueres e leve 1 de Sucos por R$ 2,99 na retirada em pedidos a partir de R$ 50");
    const tiers = deal({ discountType: "TIERS", sections: [], getSections: [], tiers: [{ by: "MONEY", from: 5000, kind: "FIXED", value: 500 }, { by: "MONEY", from: 10000, kind: "FIXED", value: 1500 }] });
    expect(dealRule(tiers)).toBe("R$ 5 OFF a partir de R$ 50 e R$ 15 OFF a partir de R$ 100");
    expect(dealRule(deal({ discountType: "TIERS", getSections: [], tiers: [{ by: "QTY", from: 2, kind: "PERCENT", value: 10 }, { by: "QTY", from: 3, kind: "PERCENT", value: 15 }] }))).toBe("10% OFF levando 2 e 15% OFF levando 3 em Hambúrgueres");
  });
  it("curtas", () => {
    expect([deal(), same(), deal({ getKind: "FREE" })].map((d) => dealValue(d))).toEqual(["Compre e leve por R$ 2,99", "2º item com 50% OFF", "Compre e ganhe brinde"]);
    expect([deal(), same(), deal({ getKind: "FREE" })].map((d) => dealTile(d))).toEqual([{ big: "R$ 2,99", small: "leve junto" }, { big: "50%", small: "OFF no 2º item" }, { big: "Brinde", small: "na compra" }]);
    expect(dealGoal(same())).toBe("levar o 2º com 50% OFF");
    expect(dealNote(deal())).toBe("Comprando 2, leva 2 na promoção. Adicionais são cobrados à parte.");
    expect(dealNote(deal({ minQty: 2 }))).toContain("Comprando 4, leva 2 na promoção.");
    expect(dealNote(deal({ getProductIds: [], getSections: [] }))).toContain("Vale a cada 2 itens.");
    expect(dealTag(deal(), undefined, "get")).toBe("R$ 2,99 levando 1 de Hambúrgueres");
  });
  it("selo do cartão da loja", () => {
    const text = (d: Deal) => todayDealText([{ ...d, days: [0, 1, 2, 3, 4, 5, 6] }], { openingHours: "", tz: "America/Sao_Paulo" }, new Date("2026-12-29T15:00:00Z"));
    expect(text(deal())).toBe("Hoje: Compre e leve por R$ 2,99");
    expect(text(deal({ discountType: "PERCENT", discountValue: 5, payWith: ["PIX"] }))).toBe("Hoje: 5% OFF no Pix");
    const badge = (d: Deal) => dealBadge(text(d)!);
    expect(badge(deal())).toBe("Leve por R$ 2,99");
    expect(badge(deal({ getKind: "PERCENT", discountValue: 50 }))).toBe("Leve com 50%");
    expect(badge(deal({ getKind: "FREE" }))).toBe("Brinde");
    expect(badge(same())).toBe("2º: 50%");
    expect(badge(deal({ discountType: "PERCENT", discountValue: 20, maxOff: 1500 }))).toBe("20%");
    expect(badge(deal({ discountType: "PERCENT", discountValue: 5, payWith: ["PIX"] }))).toBe("5%");
  });
  it("nome em comum", () => {
    expect(commonName(["Suco de uva 500 ml", "Suco de laranja 500 ml"])).toBe("suco 500 ml");
    expect(commonName(["Pizza calabresa", "Pizza portuguesa"])).toBe("pizza");
    expect(commonName(["Água", "Refrigerante"])).toBe("");
    expect(commonName(["Barba"])).toBe("barba");
    expect(commonName([])).toBe("");
  });
  it("sem travessão em nenhuma", () => {
    for (const d of [deal(), same(), deal({ getKind: "FREE" }), deal({ getKind: "FIXED" })]) expect([dealRule(d), dealValue(d), dealGoal(d), dealNote(d)].join(" ")).not.toMatch(/[—–]|undefined|NaN/);
  });
});

describe("o que falta na sacola", () => {
  it("compra feita: oferece o que dá para levar", () => {
    expect(dealHint([deal()], [burger()])).toMatchObject({ gift: 1, missing: 0, more: false, text: "Leve 1 de Sucos por R$ 2,99" });
    expect(dealHint([deal({ getKind: "FREE", discountValue: 0 })], [burger()])!.text).toBe("Escolha o brinde: 1 de Sucos");
    expect(dealHint([deal()], [burger(), juice()])).toBeNull();
    expect(dealHint([deal()], [burger(4000, 2), juice()])).toMatchObject({ gift: 1, more: true, text: "Leve mais 1 de Sucos por R$ 2,99" });
  });
  it("só o suco na sacola, ou compra pela metade", () => {
    expect(dealHint([deal()], [juice()])).toMatchObject({ missing: 1, gift: 0, text: "Falta 1 de Hambúrgueres para levar 1 de Sucos por R$ 2,99" });
    expect(dealHint([deal({ minQty: 2 })], [burger()])!.text).toBe("Falta 1 de Hambúrgueres para levar 1 de Sucos por R$ 2,99");
    expect(dealHint([deal()], [pizza()])).toBeNull();
  });
  it("2º item", () => {
    expect(dealHint([same()], [pizza()])!.text).toBe("Falta 1 de Pizzas para levar o 2º com 50% OFF");
    expect(dealHint([same()], [pizza(4000, 2)])).toBeNull();
    expect(dealGap(same(), [])).toEqual({ items: 2, money: 0, gift: 0 });
  });
});

describe("prontas para a tela", () => {
  const item = (id: string, section: string, price: number, o: object = {}): MenuProduct =>
    ({ id, name: id, description: "", price, promoPrice: null, priceType: "FIXED", measure: null, section, available: true, offHours: false, stock: null, leadTimeDays: null, topRank: null, options: [], combo: [], requiresPrescription: false, ...o }) as unknown as MenuProduct;
  const shop = [item("classico", "Hambúrgueres", 4000), item("uva", "Sucos", 1000), item("manga", "Sucos", 1200, { promoPrice: 900 }), item("agua", "Sucos", 250), item("acabou", "Sucos", 1000, { available: false }), item("pizza", "Pizzas", 5000)];
  it("quem compra, quem leva e por quanto sai", () => {
    expect(buyItems(deal(), shop).map((p) => p.id)).toEqual(["classico"]);
    expect(giftItems(deal(), shop).map((g) => [g.product.id, g.was, g.now])).toEqual([["uva", 1000, 299], ["manga", 900, 299]]);
    expect(shop.map((p) => dealRole(p, deal()))).toEqual(["buy", "get", "get", "get", null, null]);
    expect(dealRole(shop[5], same())).toBe("both");
    expect(dealFor(shop[1], [deal()])?.id).toBe("d1");
    expect(dealPrice(shop[1], [deal()])).toBeNull();
  });
  it("some quando não sobra nada para levar", () => {
    expect(dealStands(deal(), shop)).toBe(true);
    expect(dealStands(deal(), shop.filter((p) => p.section !== "Sucos"))).toBe(false);
    expect(dealHasItems(deal(), shop.filter((p) => p.section !== "Hambúrgueres"))).toBe(false);
  });
  it("sugere os sucos, com o preço da promoção", () => {
    const lines = [{ ...burger(), productId: "classico" }];
    const hint = dealHint([deal()], lines)!;
    const picks = dealPicks(hint, shop, lines, { kind: "food" });
    expect(picks.map((p) => p.id)).toEqual(["uva", "manga"]);
    expect(pickPrice(hint, picks[0], lines)).toBe(299);
  });
  it("só o suco: sugere o que completa a compra. Sem estoque, não sugere", () => {
    const lines = [{ ...juice(), productId: "uva" }];
    expect(dealPicks(dealHint([deal()], lines)!, shop, lines, { kind: "food" }).map((p) => p.id)).toEqual(["classico"]);
    const buy = [{ ...burger(), productId: "classico" }];
    expect(dealPicks(dealHint([deal()], buy)!, [{ ...shop[1], stock: 0 } as MenuProduct], buy, { kind: "food" })).toEqual([]);
  });
  it("linha do suco com o desconto dela, e o total é o da conta", () => {
    const lines = [burger(), juice(1000, 2)].map((l, i) => ({ ...l, key: `k${i}`, chosen: [], note: "" })) as unknown as CartLine[];
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [deal()] });
    expect(t).toMatchObject({ discount: 701, total: 5299 });
    expect([...giftLines([deal()], lines, t)]).toEqual([["k1", { qty: 1, off: 701 }]]);
    expect(dealProgress(deal(), lines, t).state).toBe("applied");
  });
  it("compra feita sem o suco: o cartão diz o próximo passo", () => {
    const lines = [{ ...burger(), key: "a", chosen: [] }] as unknown as CartLine[];
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [deal()] });
    expect(dealProgress(deal(), lines, t, { mode: "PICKUP" })).toMatchObject({ state: "missing", text: "Leve 1 de Sucos por R$ 2,99" });
  });
});
