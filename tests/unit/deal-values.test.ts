/** Os campos da promoção na tela da loja: o que a leitura preenche, o que vira pergunta e a troca de tipo. */
import { describe, expect, it } from "vitest";
import { EMPTY_DEAL, applyReading, dealOf, dealReady, leaveMore, openAsks, pickType, settled, valuesOf, type DealValues } from "@/components/painel/deal-values";
import { DEAL_PLAIN, type Deal } from "@/lib/deal";

const names = ["Pizza", "Bebidas"];
const items = [
  { id: "p1", name: "Pizza calabresa", section: "Pizza", price: 4500 },
  { id: "p2", name: "Refrigerante lata", section: "Bebidas", price: 400 },
];
const v = (o: Partial<DealValues> = {}): DealValues => ({ ...EMPTY_DEAL, ...o });
const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["pizza "], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o,
});

describe("promoção salva → campos", () => {
  it("cada tipo volta como foi salvo", () => {
    expect(valuesOf(deal(), names, items)).toMatchObject({ sections: ["Pizza"], scope: "SECTIONS", type: "FIXED", value: "5,00", minTotal: "" });
    expect(valuesOf(deal({ discountType: "PERCENT", discountValue: 20 }), names, items)).toMatchObject({ type: "PERCENT", value: "20" });
    expect(valuesOf(deal({ discountType: "PAY", discountValue: 0, minQty: 3, payQty: 2 }), names, items)).toMatchObject({ type: "PAY", value: "", minQty: 3, payQty: 2 });
    expect(valuesOf(deal({ discountType: "PRICE", discountValue: 7000 }), names, items)).toMatchObject({ type: "PRICE", value: "70,00", minQty: 2 });
    expect(valuesOf(deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, minTotal: 5000 }), names, items)).toMatchObject({ type: "DELIVERY", value: "", minTotal: "50,00" });
  });
  it("PAY sem um pague de verdade abre com um que vale", () => {
    expect(valuesOf(deal({ discountType: "PAY", minQty: 4, payQty: null }), names, items)).toMatchObject({ minQty: 4, payQty: 3 });
  });
});

describe("campos → promoção da frase e da conta", () => {
  it("só leva o que é do tipo", () => {
    expect(dealOf(v({ type: "PAY", minQty: 3, payQty: 2, value: "9,00", each: true, days: [5] }))).toMatchObject({ discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0, each: false });
    expect(dealOf(v({ type: "PRICE", minQty: 2, value: "70,00", minTotal: "50,00" }))).toMatchObject({ discountType: "PRICE", discountValue: 7000, payQty: null, minTotal: 5000 });
    expect(dealOf(v({ type: "DELIVERY", value: "5,00" }))).toMatchObject({ discountType: "DELIVERY", discountValue: 0 });
    expect(dealOf(v({ type: "FIXED", value: "5,00", each: true }))).toMatchObject({ discountValue: 500, each: true });
  });
  it("horário pela metade não vira frase", () => {
    expect(dealOf(v({ timed: true, from: "18:00", to: "" }))).toMatchObject({ from: "", to: "" });
    expect(dealOf(v({ timed: true, from: "18:00", to: "22:00" }))).toMatchObject({ from: "18:00", to: "22:00" });
  });
  it("pronta só quando dá para dizer a regra", () => {
    expect(dealReady(v())).toBe(false);
    expect(dealReady(v({ value: "5,00" }))).toBe(true);
    expect(dealReady(v({ value: "5,00", minQty: 0 }))).toBe(false);
    expect(dealReady(v({ value: "5,00", scope: "" }))).toBe(false);
    expect(dealReady(v({ value: "5,00", scope: "SECTIONS" }))).toBe(false);
    expect(dealReady(v({ value: "5,00", type: "" }))).toBe(false);
    expect(dealReady(v({ type: "PERCENT", value: "120" }))).toBe(false);
    expect(dealReady(v({ type: "PAY", minQty: 3, payQty: 2 }))).toBe(true);
    expect(dealReady(v({ type: "PAY", minQty: 3, payQty: 3 }))).toBe(false);
    expect(dealReady(v({ type: "DELIVERY" }))).toBe(true);
    expect(dealReady(v({ type: "DELIVERY", minTotal: "abc" }))).toBe(false);
  });
});

describe("o que a leitura preenche", () => {
  const read = (fill: Parameters<typeof applyReading>[1], asks: string[] = [], from = v()) => applyReading(from, fill, asks, names, items);
  it("põe o que veio e mantém o resto", () => {
    expect(read({ title: "Segunda da pizza", when: "WEEK", days: [1], day: "", scope: "SECTIONS", sections: ["Pizza"], productIds: [], type: "FIXED", value: "5,00", each: false, minQty: 2, minTotal: "" })).toEqual(
      v({ title: "Segunda da pizza", days: [1], scope: "SECTIONS", sections: ["Pizza"], value: "5,00", minQty: 2 }),
    );
    expect(read({ type: "PERCENT", value: "10" }, [], v({ title: "Minha promoção", days: [2] }))).toMatchObject({ title: "Minha promoção", days: [2], type: "PERCENT", value: "10" });
  });
  it("não chuta: o que virou pergunta fica sem escolha, para a loja não salvar sem ver", () => {
    expect(read({ title: "Promoção" }, ["scope", "minQty", "discount"])).toMatchObject({ scope: "", minQty: 0, type: "", value: "" });
    // é só um aviso: o campo veio preenchido
    expect(read({ scope: "SECTIONS", sections: ["Pizza"], minQty: 2, type: "FIXED", value: "5,00" }, ["scope", "discount"])).toMatchObject({ scope: "SECTIONS", minQty: 2, type: "FIXED" });
  });
  it("a pergunta não apaga o que a pessoa já tinha escolhido", () => {
    const mine = v({ scope: "ITEMS", productIds: ["p1"], minQty: 3, type: "PERCENT", value: "15" });
    expect(read({}, ["scope", "minQty", "discount"], mine)).toEqual(mine);
  });
  it("seção ou item que não é da loja não entra", () => {
    expect(read({ scope: "SECTIONS", sections: ["Pizza", "Outra"], productIds: [] }).sections).toEqual(["Pizza"]);
    expect(read({ scope: "ITEMS", sections: [], productIds: ["p2", "x"] }).productIds).toEqual(["p2"]);
  });
  it("leve e pague sem quantidade que sirva não quebra a tela", () => {
    expect(read({ type: "PAY", value: "", minQty: 3, payQty: 2 })).toMatchObject({ type: "PAY", minQty: 3, payQty: 2 });
    expect(read({ type: "PAY", value: "", minQty: 3 }, [], v({ payQty: 9 }))).toMatchObject({ minQty: 3, payQty: 2 });
  });
});

describe("troca de tipo e quantidades", () => {
  it("o valor não passa de um tipo para outro, e o que foi escrito volta", () => {
    const kept = new Map();
    const a = pickType(v({ value: "5,00" }), "PERCENT", kept);
    expect(a).toMatchObject({ type: "PERCENT", value: "" });
    const b = pickType(v({ ...a, value: "20" }), "FIXED", kept);
    expect(b).toMatchObject({ type: "FIXED", value: "5,00" });
    expect(pickType(v({ ...v(), ...b }), "PERCENT", kept)).toMatchObject({ value: "20" });
  });
  it("leve e pague começa num par que vale, e voltar devolve a quantidade de antes", () => {
    const kept = new Map();
    const pay = pickType(v({ value: "5,00" }), "PAY", kept);
    expect(pay).toMatchObject({ type: "PAY", minQty: 3, payQty: 2 });
    expect(pickType(v(pay), "FIXED", kept)).toMatchObject({ minQty: 1, value: "5,00" });
    expect(pickType(v({ minQty: 5 }), "PAY", new Map())).toMatchObject({ minQty: 5, payQty: 4 });
  });
  it("mudar o leve mantém quantos saem de graça", () => {
    expect(leaveMore(v({ minQty: 3, payQty: 2 }), 4)).toEqual({ minQty: 4, payQty: 3 });
    expect(leaveMore(v({ minQty: 4, payQty: 2 }), 3)).toEqual({ minQty: 3, payQty: 1 });
    expect(leaveMore(v({ minQty: 3, payQty: 1 }), 2)).toEqual({ minQty: 2, payQty: 1 });
  });
});

describe("perguntas", () => {
  const asks = [
    { field: "days" as const, text: "Quando vale? Escolha os dias." },
    { field: "scope" as const, text: "O que participa?" },
  ];
  it("some quando a pessoa responde, não quando só mexe", () => {
    expect(settled("days", v())).toBe(false);
    expect(settled("days", v({ days: [1] }))).toBe(true);
    expect(settled("days", v({ when: "DAY" }))).toBe(false);
    expect(settled("scope", v({ scope: "SECTIONS" }))).toBe(false);
    expect(settled("time", v({ timed: true, from: "18:00", to: "" }))).toBe(false);
    expect(settled("time", v())).toBe(true);
    expect(settled("minQty", v({ minQty: 0 }))).toBe(false);
    expect(settled("discount", v({ type: "PAY", minQty: 3, payQty: 2 }))).toBe(true);
    expect(settled("title", v({ title: " a " }))).toBe(false);
    expect(openAsks(asks, { days: [1] }, v({ days: [1] }))).toEqual([asks[1]]);
    expect(openAsks(asks, { scope: "SECTIONS" }, v({ scope: "SECTIONS" }))).toEqual(asks);
    expect(openAsks(asks, { title: "Oi" }, v({ title: "Oi", days: [1] }))).toEqual(asks);
  });
});
