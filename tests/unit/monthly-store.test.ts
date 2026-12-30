/** Serviço por mês na loja, na sacola, nas promoções e no pedido: a duração certa, uma vez só e sem parecer que repete. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CartLineRow } from "@/components/site/cart/cart-ui";
import { MonthNote } from "@/components/site/store/month-note";
import { monthOf, monthSaid } from "@/components/site/store/month-text";
import { dealRole } from "@/components/site/store/deal-view";
import { dealExample, dealWarning, joining, taking } from "@/components/painel/deal-utils";
import type { MenuProduct } from "@/components/site/store/types";
import { resolveLines, type CartProduct, type StoredLine } from "@/lib/cart";
import { comboEligible } from "@/lib/combo";
import { DEAL_PLAIN, dealHasItems, dealSaves, type Deal } from "@/lib/deal";
import { CONSULT, MONTHLY_ONCE, buildMonthly, eachVisitTime } from "@/lib/monthly";
import { optionsText } from "@/lib/cart";
import { priceText, shownPrice } from "@/lib/price-type";

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const BUILT = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;
const offer = { visits: 1, word: ["consulta", "consultas"] as const };
const product = {
  id: "p1", name: "Acompanhamento", description: "", price: BUILT.price, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "Consultas", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "x", options: BUILT.options, combo: [], apart: 0, windows: [], offHours: false, durationMin: 60, questions: [], asks: [], requiresPrescription: false, monthly: offer,
} as unknown as MenuProduct;
const line = (over: Partial<StoredLine> = {}): StoredLine => ({ key: "k", productId: "p1", qty: 1, note: "", options: ["mes_3"], ...over });
const lines = (list: StoredLine[]) => resolveLines(list, new Map([["p1", product as unknown as CartProduct]]));
const deal = (over: Partial<Deal>): Deal => ({
  ...DEAL_PLAIN, id: "d", title: "Promo", description: "", imageUrl: null, days: [0, 1, 2, 3, 4, 5, 6], startDay: null, endDay: null, from: null, to: null, sections: [], productIds: [], discountType: "PERCENT", discountValue: 10, minQty: 1, payQty: null, each: false, minTotal: 0, ...over,
}) as Deal;

describe("sacola", () => {
  it("leva a duração escolhida pelo preço do período, uma vez só", () => {
    const [l] = lines([line({ qty: 4 })]);
    expect(l).toMatchObject({ qty: 1, unitPrice: 60_000, lineTotal: 60_000, monthly: offer });
    expect(monthOf(offer, l.chosen)).toEqual({ months: 3, text: "3 meses, 1 consulta por mês" });
    expect(optionsText(monthSaid(offer, l.chosen))).toBe("3 meses, 1 consulta por mês");
  });
  it("duração que a loja não vende mais sai da sacola, e “pedir de novo” não troca por outra", () => {
    expect(lines([line({ options: ["mes_6"] })])).toEqual([]);
    expect(lines([line({ options: [] })])).toEqual([]);
  });
  it("item comum não muda: a quantidade continua", () => {
    const plain = { ...product, monthly: undefined } as unknown as CartProduct;
    const [l] = resolveLines([line({ qty: 4 })], new Map([["p1", plain]]));
    expect(l.qty).toBe(4);
    expect("monthly" in l).toBe(false);
  });
  it("a linha diz a duração, quantas por mês e que nada se repete, sem − e +", () => {
    const html = flat(renderToStaticMarkup(createElement(CartLineRow, { line: lines([line()])[0], product, onQty: () => {}, onEdit: () => {} })));
    expect(html).toContain("3 meses, 1 consulta por mês");
    expect(html).toContain(MONTHLY_ONCE);
    expect(html).toContain("R$ 600,00");
    expect(html).toContain("Remover");
    expect(html).not.toContain("Quantidade de");
  });
});

describe("ficha", () => {
  const note = (picked: string[]) => flat(renderToStaticMarkup(createElement(MonthNote, { product, picked })));
  it("antes de escolher, quantas por mês e o aviso; depois, a duração com o preço do período", () => {
    expect(note([])).toContain("1 consulta por mês");
    expect(note([])).toContain(MONTHLY_ONCE);
    expect(note(["mes_3"])).toContain("3 meses, 1 consulta por mês");
    expect(note(["mes_3"])).toContain("R$ 600,00 pelos 3 meses");
    // 600 em 3 meses não vira 200 por mês
    expect(note(["mes_3"])).not.toContain("200");
  });
  it("sem quantas por mês, só a duração", () => {
    const html = flat(renderToStaticMarkup(createElement(MonthNote, { product: { ...product, monthly: { ...offer, visits: null } }, picked: ["mes_1"] })));
    expect(html).toContain("R$ 250,00 por 1 mês");
    expect(html).not.toContain("consulta");
  });
  it("na lista, o menor preço com a duração dele", () => {
    expect(flat(priceText(shownPrice(product)))).toBe("a partir de R$ 250,00 por 1 mês");
  });
});

describe("combo e promoção por quantidade", () => {
  const month = lines([line()]);
  it("por mês não entra em combo", () => {
    expect(comboEligible({ ...product, comboItems: null } as never)).toBe(false);
  });
  it("não conta em leve e pague, preço especial, compre e leve, faixa por itens nem “a partir de N itens”", () => {
    const three = [...month, ...lines([line({ key: "b", options: ["mes_1"] })]), { ...month[0], key: "c" }];
    for (const d of [
      deal({ discountType: "PAY", minQty: 3, payQty: 2 }),
      deal({ discountType: "PRICE", discountValue: 5_000 }),
      deal({ discountType: "BUY", minQty: 1, getQty: 1, getKind: "FREE" }),
      deal({ discountType: "TIERS", tiers: [{ by: "QTY", from: 2, kind: "PERCENT", value: 10 }, { by: "QTY", from: 3, kind: "PERCENT", value: 20 }] }),
      deal({ minQty: 2 }),
    ]) {
      expect(dealSaves(d, three), d.discountType).toBe(0);
      expect(dealRole(product, d), d.discountType).toBeNull();
      expect(dealHasItems(d, [product]), d.discountType).toBe(false);
    }
  });
  it("desconto simples continua valendo", () => {
    expect(dealSaves(deal({}), month)).toBe(6_000);
    expect(dealSaves(deal({ discountType: "TIERS", tiers: [{ by: "MONEY", from: 10_000, kind: "PERCENT", value: 10 }, { by: "MONEY", from: 50_000, kind: "PERCENT", value: 20 }] }), month)).toBe(12_000);
    expect(dealRole(product, deal({}))).toBe("buy");
  });
});

describe("promoções no painel", () => {
  const month = { id: "p1", name: "Acompanhamento", section: "Consultas", price: 25_000, top: 60_000, monthly: true };
  const visit = { id: "p2", name: "Consulta", section: "Consultas", price: 20_000 };
  const three = deal({ discountType: "PAY", minQty: 3, payQty: 2 });
  it("o que participa e o exemplo não contam o item por mês", () => {
    expect(joining(three, [month, visit])).toEqual([visit]);
    expect(joining(deal({}), [month, visit])).toEqual([month, visit]);
    expect(dealExample(deal({ minTotal: 100_000 }), [month])).toBeNull();
    expect(taking(deal({ discountType: "BUY", getKind: "FREE", getQty: 1 }), [month])).toEqual([]);
  });
  it("avisa quando só ele foi escolhido", () => {
    expect(dealWarning(three, [month])).toBe("Itens por mês não entram em promoção que conta itens.");
    expect(dealWarning(deal({ discountType: "BUY", getKind: "FREE", getQty: 1 }), [month])).toBe("Itens por mês não entram em promoção que conta itens.");
    expect(dealWarning(three, [month, visit])).not.toBe("Itens por mês não entram em promoção que conta itens.");
  });
});

describe("tempo ao lado do preço do pacote", () => {
  it("diz que é de cada consulta, com a palavra do ramo", () => {
    expect(eachVisitTime("≈ 1h", CONSULT)).toBe("1h cada consulta");
    expect(eachVisitTime("≈ 45 min", ["corte", "cortes"])).toBe("45 min cada corte");
    expect(eachVisitTime(null, CONSULT)).toBeNull();
  });
});
