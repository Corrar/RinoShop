/** Compre e leve, faixas, teto e condições no painel: o formulário, os erros por campo, o exemplo e os avisos. */
import { describe, expect, it } from "vitest";
import { dealExample, dealSchema, dealWarning, type DealItem } from "@/components/painel/deal-utils";
import { EMPTY_DEAL, dealOf, dealReady, pickKind, pickType, valuesOf, type DealValues } from "@/components/painel/deal-values";
import { DEAL_PLAIN, dealRule, parseDeal, type Deal } from "@/lib/deal";

const form = (over: Record<string, string> = {}) => ({
  title: "Terça do lanche", description: "", imageUrl: "", when: "WEEK", days: "2", day: "", timed: "", from: "", to: "",
  scope: "SECTIONS", sections: '["Hambúrgueres"]', productIds: "[]", minQty: "1", each: "1", discountType: "BUY", discountValue: "2,99",
  getScope: "SECTIONS", getSections: '["Sucos","Bebidas"]', getProductIds: "[]", getQty: "1", getKind: "PRICE", ...over,
});
const read = (over: Record<string, string> = {}) => dealSchema("2026-12-28").safeParse(form(over));
const ok = (over: Record<string, string> = {}) => {
  const r = read(over);
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  return r.data;
};
const errors = (over: Record<string, string>) => {
  const r = read(over);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]));
};
const rows = (...list: [string, string, string?][]) => JSON.stringify(list.map(([from, value, kind = "PERCENT"]) => ({ from, value, kind })));

describe("compre e leve no formulário", () => {
  it("hambúrguer + suco por R$ 2,99", () => {
    expect(ok()).toMatchObject({ discountType: "BUY", sections: ["Hambúrgueres"], minQty: 1, each: true, getSections: ["Sucos", "Bebidas"], getProductIds: [], getQty: 1, getKind: "PRICE", discountValue: 299, payQty: null, tiers: [], maxOff: 0, payWith: [], receive: "" });
  });
  it("brinde não tem valor, e os mesmos itens não guardam lista", () => {
    expect(ok({ getKind: "FREE", discountValue: "9,00" })).toMatchObject({ getKind: "FREE", discountValue: 0 });
    expect(ok({ getScope: "SAME", getKind: "PERCENT", discountValue: "50", maxOff: "20,00" })).toMatchObject({ getSections: [], getProductIds: [], discountValue: 50, maxOff: 2000 });
    expect(ok({ getScope: "ITEMS", getProductIds: '["a","a","b"]' })).toMatchObject({ getSections: [], getProductIds: ["a", "b"] });
  });
  it("diz o que falta, no campo certo", () => {
    expect(errors({ getScope: "", getKind: "" })).toEqual({ getScope: "Escolha o que o cliente leva.", getKind: "Escolha como o item sai." });
    expect(errors({ scope: "" })).toEqual({ scope: "Escolha o que o cliente compra." });
    expect(errors({ getSections: "[]" })).toEqual({ getSections: "Escolha pelo menos uma seção." });
    expect(errors({ getScope: "ITEMS" })).toEqual({ getProductIds: "Escolha pelo menos um item." });
    expect(errors({ getQty: "6" })).toEqual({ getQty: "Use de 1 a 5 itens." });
    expect(errors({ discountValue: "" })).toEqual({ discountValue: "Informe por quanto sai o item (ex.: 2,99)." });
    expect(errors({ getKind: "PERCENT", discountValue: "101" })).toEqual({ discountValue: "Informe uma porcentagem de 1 a 100." });
    expect(errors({ getKind: "FIXED", discountValue: "0" })).toEqual({ discountValue: "Informe o valor do desconto (ex.: 5,00)." });
    expect(Object.keys(errors({ getKind: "SORTEIO" }))).toEqual(["getKind"]);
  });
  it("em outro tipo, o que ficou nos campos não conta", () => {
    expect(ok({ discountType: "FIXED", maxOff: "x", tiers: "x", getQty: "9" })).toMatchObject({ getSections: [], getQty: 1, getKind: "PRICE", tiers: [], maxOff: 0 });
  });
});

describe("faixas, teto e condições no formulário", () => {
  it("por quantidade e por valor", () => {
    expect(ok({ discountType: "TIERS", minQty: "", tiers: rows(["2", "10"], ["3", "15"]) })).toMatchObject({ minQty: 1, discountValue: 0, each: false, tiers: [{ by: "QTY", from: 2, kind: "PERCENT", value: 10 }, { by: "QTY", from: 3, kind: "PERCENT", value: 15 }] });
    expect(ok({ discountType: "TIERS", tierBy: "MONEY", tiers: rows(["50,00", "5,00", "FIXED"], ["100", "15", "FIXED"]) }).tiers).toEqual([{ by: "MONEY", from: 5000, kind: "FIXED", value: 500 }, { by: "MONEY", from: 10000, kind: "FIXED", value: 1500 }]);
  });
  it("precisa crescer, e a mensagem diz qual faixa", () => {
    const bad = (tiers: string, tierBy = "QTY") => errors({ discountType: "TIERS", tiers, tierBy }).tiers;
    expect(bad("[]")).toBe("Use de 2 a 4 faixas.");
    expect(bad("x")).toBe("Use de 2 a 4 faixas.");
    expect(bad(rows(["2", "10"], ["2", "15"]))).toBe("Faixa 2: peça mais do que na faixa 1.");
    expect(bad(rows(["2", "10"], ["3", "10"]))).toBe("Faixa 2: o desconto precisa ser maior que o da faixa anterior.");
    expect(bad(rows(["2", "10"], ["", "15"]))).toBe("Faixa 2: diga quantos itens.");
    expect(bad(rows(["2", ""], ["3", "15"]))).toBe("Faixa 1: informe uma porcentagem de 1 a 100.");
    expect(bad(rows(["5", "5", "FIXED"], ["10", "6", "FIXED"]), "MONEY")).toBe("Faixa 1: o desconto precisa ser menor que a compra.");
    expect(bad(rows(["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"]))).toBe("Use de 2 a 4 faixas.");
    expect(bad("[null,1]")).toBe("Faixa 1: diga quantos itens.");
  });
  it("teto só em %", () => {
    expect(ok({ discountType: "PERCENT", discountValue: "20", maxOff: "15,00" }).maxOff).toBe(1500);
    expect(ok({ discountType: "FIXED", maxOff: "15,00" }).maxOff).toBe(0);
    expect(Object.keys(errors({ discountType: "PERCENT", discountValue: "20", maxOff: "abc" }))).toEqual(["maxOff"]);
  });
  it("pagar e receber; todas as formas = qualquer uma", () => {
    expect(ok({ payWith: '["PIX","BOLETO"]', receive: "PICKUP" })).toMatchObject({ payWith: ["PIX"], receive: "PICKUP" });
    expect(ok({ payWith: '["PIX","CARD","CASH"]' }).payWith).toEqual([]);
    expect(errors({ discountType: "DELIVERY", receive: "PICKUP" })).toEqual({ receive: "Entrega grátis não vale na retirada." });
    expect(Object.keys(errors({ receive: "MOTO" }))).toEqual(["receive"]);
  });
});

const deal = (o: Partial<Deal> = {}): Deal => ({ ...parseDeal({ id: "d", title: "x", description: "", imageUrl: null, days: [2], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: ["Hambúrgueres"], productIds: [], minQty: 1, each: true, discountType: "BUY", discountValue: 299, payQty: null, minTotal: 0, ...DEAL_PLAIN, getSections: ["Sucos"] }), ...o });
const items: DealItem[] = [
  { id: "h1", name: "Hambúrguer clássico", section: "Hambúrgueres", price: 3700 },
  { id: "h2", name: "Hambúrguer duplo", section: "Hambúrgueres", price: 4100 },
  { id: "s1", name: "Suco de uva", section: "Sucos", price: 1000 },
];
const plain = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;

describe("exemplo e aviso", () => {
  it("a conta que a loja lê", () => {
    expect(plain(dealExample(deal(), items))).toBe("Hambúrguer duplo + Suco de uva: de R$ 51,00 por R$ 43,99");
    expect(plain(dealExample(deal({ getKind: "FREE", discountValue: 0, minQty: 2 }), items))).toBe("2x Hambúrguer duplo + Suco de uva: de R$ 92,00 por R$ 82,00");
    expect(plain(dealExample(deal({ getSections: [], getKind: "PERCENT", discountValue: 50 }), items))).toBe("2x Hambúrguer duplo: de R$ 82,00 por R$ 61,50");
    expect(plain(dealExample(deal({ minTotal: 9000 }), items))).toBe("2x Hambúrguer duplo + Suco de uva: de R$ 92,00 por R$ 84,99");
    expect(dealExample(deal({ getSections: ["Vazia"] }), items)).toBeNull();
    const tiers = deal({ discountType: "TIERS", getSections: [], tiers: [{ by: "QTY", from: 2, kind: "PERCENT", value: 10 }, { by: "QTY", from: 3, kind: "PERCENT", value: 15 }] });
    expect(plain(dealExample(tiers, items))).toBe("2x Hambúrguer duplo: de R$ 82,00 por R$ 73,80");
  });
  it("preço que não ajuda, item caro no meio e brinde maior que a compra", () => {
    expect(dealWarning(deal(), items)).toBeNull();
    expect(plain(dealWarning(deal({ discountValue: 1000 }), items))).toBe("Com esse preço ninguém ganha desconto: Suco de uva, o item mais caro, já custa R$ 10,00.");
    expect(plain(dealWarning(deal(), [...items, { id: "v", name: "Vinho", section: "Sucos", price: 6000 }]))).toBe("Confira o que o cliente pode levar: Vinho, de R$ 60,00, também sai por R$ 2,99.");
    expect(plain(dealWarning(deal({ getKind: "FREE", discountValue: 0 }), [...items, { id: "v", name: "Vinho", section: "Sucos", price: 6000 }]))).toContain("O brinde pode custar mais que a compra: Vinho é R$ 60,00");
    expect(dealWarning(deal({ getSections: ["Queijos"] }), [...items, { id: "q", name: "Queijo", section: "Queijos", price: 5000, loose: true }])).toBe("Itens vendidos por peso ou medida não podem ser levados com desconto.");
  });
});

describe("os valores da tela", () => {
  const v: DealValues = { ...EMPTY_DEAL, ...pickType(EMPTY_DEAL, "BUY", new Map()), days: [2], scope: "SECTIONS", sections: ["Hambúrgueres"] };
  it("escolher o tipo: 1 compra, vale a cada compra, ainda sem o que se leva", () => {
    expect(v).toMatchObject({ type: "BUY", minQty: 1, each: true, getScope: "", getKind: "PRICE", getQty: 1 });
    expect(dealReady(v)).toBe(false);
    const full = { ...v, value: "2,99", getScope: "SECTIONS" as const, getSections: ["Sucos"] };
    expect(dealReady(full)).toBe(true);
    expect(dealRule(dealOf(full))).toBe("Compre 1 de Hambúrgueres e leve 1 de Sucos por R$ 2,99");
  });
  it("ir e voltar de tipo devolve o que estava", () => {
    const kept = new Map();
    const fixed = { ...EMPTY_DEAL, value: "5,00" };
    const buy = { ...fixed, ...pickType(fixed, "BUY", kept) };
    expect(buy.value).toBe("");
    expect(pickType(buy, "FIXED", kept)).toMatchObject({ type: "FIXED", value: "5,00", each: false });
  });
  it("50% não vira R$ 50", () => {
    expect(pickKind({ getKind: "PERCENT", value: "50" }, "FIXED").value).toBe("");
    expect(pickKind({ getKind: "PRICE", value: "2,99" }, "FIXED").value).toBe("2,99");
  });
  it("salvar, abrir e montar de novo dá a mesma promoção", () => {
    const names = ["Hambúrgueres", "Sucos"];
    for (const d of [
      deal(), deal({ getKind: "PERCENT", discountValue: 50, maxOff: 1500, getSections: [] }), deal({ getKind: "FREE", discountValue: 0, getSections: [], getProductIds: ["s1"], getQty: 2 }),
      deal({ discountType: "TIERS", getSections: [], each: false, discountValue: 0, payWith: ["PIX"], receive: "PICKUP", maxOff: 1500, tiers: [{ by: "MONEY", from: 5000, kind: "PERCENT", value: 5 }, { by: "MONEY", from: 10050, kind: "PERCENT", value: 15 }] }),
    ]) {
      const back = dealOf(valuesOf(d, names, items));
      expect({ ...back, id: d.id, from: "00:00", to: "00:00" }).toEqual(d);
      expect(dealReady(valuesOf(d, names, items))).toBe(true);
    }
  });
});

it("sem nada preenchido, todos os avisos vêm de uma vez, com o nome primeiro", () => {
  const r = dealSchema("2027-01-04").safeParse({ title: "", when: "WEEK", days: "", scope: "", minQty: "1", discountType: "" });
  expect(r.success ? [] : [...new Set(r.error.issues.map((i) => String(i.path[0])))].slice(0, 4)).toEqual(["title", "days", "scope", "discountType"]);
});
