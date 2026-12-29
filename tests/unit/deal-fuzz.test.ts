/** Tentativas de quebrar a conta da promoção do dia com sacolas sorteadas (semente fixa: a mesma falha se repete). */
import { describe, expect, it } from "vitest";
import { addLine, computeTotals, resolveLines, type CartCoupon, type CartLine, type CartProduct } from "@/lib/cart";
import { DEAL_PLAIN, DEAL_TYPES, GET_KINDS, dealSaves, type Deal } from "@/lib/deal";
import { dealPrice } from "@/components/site/store/deal-view";
import type { MenuProduct } from "@/components/site/store/types";

let seed = 7;
const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
const pick = <T>(list: readonly T[]) => list[rnd(list.length)];

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Promo", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: [], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o,
});
const anyDeal = (): Deal => {
  const discountType = pick(DEAL_TYPES);
  const minQty = discountType === "PAY" ? 2 + rnd(4) : 1 + rnd(4);
  const getKind = pick(GET_KINDS);
  const by = pick(["QTY", "MONEY"] as const);
  const kind = pick(["PERCENT", "FIXED"] as const);
  const step = by === "QTY" ? 1 + rnd(3) : 1000 + rnd(4000);
  return deal({
    ...(discountType === "BUY" ? { getKind, getQty: 1 + rnd(3), getSections: pick([[], ["A"], ["B"], ["A", "B"]]) } : {}),
    ...(discountType === "TIERS" ? { tiers: [1, 2, 3].slice(0, 2 + rnd(2)).map((n) => ({ by, from: n * step, kind, value: n * (kind === "PERCENT" ? 1 + rnd(5) + 10 * n : 300 * n) })) } : {}),
    ...(rnd(3) ? {} : { maxOff: 1 + rnd(3000) }), ...(rnd(5) ? {} : { payWith: ["PIX" as const] }), ...(rnd(5) ? {} : { receive: pick(["PICKUP", "DELIVERY"] as const) }),
    id: `d${rnd(99)}`, discountType, minQty, each: rnd(2) === 1, payQty: discountType === "PAY" ? 1 + rnd(minQty - 1) : null,
    discountValue: discountType === "PERCENT" || (discountType === "BUY" && getKind === "PERCENT") ? 1 + rnd(100) : discountType === "PAY" || discountType === "DELIVERY" || discountType === "TIERS" || (discountType === "BUY" && getKind === "FREE") ? 0 : 1 + rnd(9000),
    minTotal: rnd(3) ? 0 : rnd(12000), sections: rnd(2) ? [] : ["A"],
  });
};
const anyLine = (n: number): CartLine => {
  const quote = rnd(12) === 0;
  const unitPrice = quote ? 0 : rnd(8) === 0 ? 0 : 1 + rnd(9000);
  const kilo = !quote && rnd(8) === 0;
  const qty = kilo ? 1 : 1 + rnd(5);
  return {
    key: `k${n}`, productId: `p${n}`, name: "x", qty, unitPrice, listPrice: unitPrice, lineTotal: unitPrice * qty, note: "", chosen: [], section: pick(["A", "B"]),
    ...(quote ? { priceType: "QUOTE" as const } : {}), ...(kilo ? { measure: { unit: "kg" } as never } : rnd(3) === 0 ? { extras: rnd(unitPrice + 1) } : {}),
  } as CartLine;
};
const coupon = (): CartCoupon | null =>
  rnd(2) ? null : ({ id: "c", code: "C", title: "", discountType: pick(["PERCENT", "FIXED", "FREE_DELIVERY"]), discountValue: 1 + rnd(60), minOrder: rnd(2) ? null : rnd(9000), oncePerCustomer: false, firstOrderOnly: false } as CartCoupon);

describe("sacolas sorteadas", () => {
  it("nunca sai negativo, nunca desconta mais que os itens, nunca cobra mais do que sem promoção", () => {
    for (let i = 0; i < 12000; i++) {
      const lines = Array.from({ length: 1 + rnd(5) }, (_, n) => anyLine(n));
      const mode = pick(["DELIVERY", "PICKUP", null] as const);
      const deliveryFee = mode === "PICKUP" ? 0 : pick([null, 0, 300, 900]);
      const base = { lines, mode, deliveryFee, coupon: coupon(), payment: pick([null, "PIX", "CARD"] as const) };
      const t = computeTotals({ ...base, deals: Array.from({ length: rnd(4) }, anyDeal) });
      const plain = computeTotals(base);
      const ctx = JSON.stringify({ lines, deal: t.deal, i });
      expect(Number.isInteger(t.total) && t.total >= 0, ctx).toBe(true);
      expect(t.discount, ctx).toBeLessThanOrEqual(t.subtotal);
      expect(t.deliveryDiscount, ctx).toBeLessThanOrEqual(t.deliveryFee ?? 0);
      expect(t.total, ctx).toBeLessThanOrEqual(plain.total);
      expect(t.total, ctx).toBe(t.subtotal - t.discount + (t.deliveryCharged ?? 0));
      // promoção e cupom nunca juntos
      if (t.deal) expect(t.coupon).toBeNull();
    }
  });
  it("pôr mais um item nunca diminui o desconto: a sacola não sobe mais que o preço dele", () => {
    for (let i = 0; i < 12000; i++) {
      const d = anyDeal();
      const lines = Array.from({ length: 1 + rnd(4) }, (_, n) => anyLine(n));
      const more = [...lines, { ...anyLine(9), qty: 1 }];
      more[more.length - 1].lineTotal = more[more.length - 1].unitPrice;
      expect(dealSaves(d, more, 500), JSON.stringify({ d, more, i })).toBeGreaterThanOrEqual(dealSaves(d, lines, 500));
    }
  });
});

describe("escolha a mais", () => {
  const p: CartProduct = {
    id: "p1", name: "Lanche", price: 2000, promoPrice: null, available: true, section: "A",
    options: [{ id: "mol", name: "Molhos", min: 1, max: 3, choices: [{ id: "ketchup", name: "Ketchup", price: 0 }, { id: "cheddar", name: "Cheddar", price: 500 }, { id: "alho", name: "Alho", price: 200 }] }],
  };
  const bag = (options: string[]) => resolveLines(addLine([], "p1", 1, "", options), new Map([["p1", p]]));
  const total = (options: string[]) => computeTotals({ lines: bag(options), mode: "PICKUP", deliveryFee: 0, coupon: null, deals: [deal({ discountType: "PRICE", minQty: 1, discountValue: 1500 })] }).total;
  it("juntar um molho grátis não encarece o que já estava no preço especial", () => {
    expect(total(["cheddar"])).toBe(1500);
    expect(total(["cheddar", "ketchup"])).toBe(1500);
    expect(total(["cheddar", "alho"])).toBe(1700);
  });
});

describe("preço riscado e preço cobrado", () => {
  const item = (id: string, price: number): MenuProduct =>
    ({ id, name: id, description: "", price, promoPrice: null, priceType: "FIXED", measure: null, section: "A", available: true, stock: null, leadTimeDays: null, options: [], combo: [], requiresPrescription: false }) as unknown as MenuProduct;
  const lineOf = (p: MenuProduct) => ({ key: p.id, productId: p.id, qty: 1, unitPrice: p.price, lineTotal: p.price, section: p.section, chosen: [], note: "", name: p.name }) as unknown as CartLine;
  it("duas promoções de preço no mesmo dia não somam: nenhum item mostra um preço que a sacola não cobraria", () => {
    const [a, b] = [item("pizza", 4000), item("suco", 1200)];
    const deals = [deal({ id: "x", discountType: "PRICE", minQty: 1, discountValue: 3000, productIds: ["pizza"] }), deal({ id: "y", discountType: "PRICE", minQty: 1, discountValue: 800, productIds: ["suco"] })];
    const shown = [a, b].reduce((n, p) => n + (dealPrice(p, deals)?.promoPrice ?? p.price), 0);
    const charged = computeTotals({ lines: [a, b].map(lineOf), mode: "PICKUP", deliveryFee: 0, coupon: null, deals }).total;
    expect(charged).toBeLessThanOrEqual(shown);
    // uma só: o preço riscado é o que se paga
    expect(dealPrice(a, [deals[0]])).toMatchObject({ promoPrice: 3000 });
  });
});
