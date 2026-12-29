/** Os cartões de tipo do formulário da promoção (com os atalhos de Compre e leve), a busca de itens e o que ainda falta. */
import { describe, expect, it } from "vitest";
import { SHAPES, findItems, moreOn, nextStep, pickShape, shapeExample, shapeOf, togglePay, type DealShape } from "@/components/painel/deal-shapes";
import { EMPTY_DEAL, dealOf, dealReady, type DealValues } from "@/components/painel/deal-values";
import { DEAL_TYPES, dealRule } from "@/lib/deal";

const v = (o: Partial<DealValues> = {}): DealValues => ({ ...EMPTY_DEAL, type: "", ...o });
const walk = (from: DealValues, ...shapes: DealShape[]) => {
  const kept = new Map();
  return shapes.reduce((c, s) => ({ ...c, ...pickShape(c, s, kept) }), from);
};

describe("cartões de tipo", () => {
  it("todo tipo do app tem um cartão, com nome curto e um exemplo em cada ramo", () => {
    const types = new Set(SHAPES.map((s) => (s === "GIFT" || s === "SECOND" ? "BUY" : s)));
    expect([...types].sort()).toEqual([...DEAL_TYPES].sort());
    for (const s of SHAPES) for (const kind of ["food", "fashion", "service", "retail"] as const) {
      const text = shapeExample(s, kind).join("");
      expect(text.length, `${s} ${kind}`).toBeGreaterThan(4);
      expect(text.length, `${s} ${kind}`).toBeLessThanOrEqual(20);
    }
  });
  it("brinde e 2º com desconto são Compre e leve", () => {
    expect(shapeOf(v())).toBe("");
    expect(walk(v(), "GIFT")).toMatchObject({ type: "BUY", getKind: "FREE", getScope: "", minQty: 1, each: true });
    expect(walk(v(), "SECOND")).toMatchObject({ type: "BUY", getKind: "PERCENT", getScope: "SAME", minQty: 1, getQty: 1, value: "" });
    for (const s of SHAPES) expect(shapeOf(walk(v(), s))).toBe(s);
    const second = { ...walk(v(), "SECOND"), value: "50" };
    expect(dealReady(second)).toBe(true);
    expect(dealRule(dealOf(second))).toBe("2º item com 50% OFF");
  });
  it("trocar não perde o que ainda serve, e voltar devolve o valor", () => {
    const buy: DealValues = { ...walk(v(), "BUY"), minQty: 2, getScope: "ITEMS", getProductIds: ["s1"], getQty: 2, value: "2,99" };
    const kept = new Map();
    const gift = { ...buy, ...pickShape(buy, "GIFT", kept) };
    expect(gift).toMatchObject({ getKind: "FREE", value: "", minQty: 2, getScope: "ITEMS", getProductIds: ["s1"], getQty: 2, each: true });
    const second = { ...gift, ...pickShape(gift, "SECOND", kept) };
    expect(second).toMatchObject({ getScope: "SAME", getKind: "PERCENT", getProductIds: ["s1"] });
    const back = { ...second, ...pickShape(second, "BUY", kept) };
    expect(back).toMatchObject({ getKind: "PRICE", value: "2,99", getScope: "ITEMS", getProductIds: ["s1"] });
  });
  it("mudou o que se leva no brinde: voltar para Compre e leve mantém a escolha nova", () => {
    const kept = new Map();
    const buy: DealValues = { ...walk(v(), "BUY"), getScope: "SECTIONS", getSections: ["Sucos"], value: "2,99" };
    const gift = { ...buy, ...pickShape(buy, "GIFT", kept), getScope: "ITEMS" as const, getProductIds: ["s1"], minQty: 3 };
    expect({ ...gift, ...pickShape(gift, "BUY", kept) }).toMatchObject({ getScope: "ITEMS", getProductIds: ["s1"], value: "2,99", minQty: 3 });
  });
  it("de R$ OFF para faixas e de volta", () => {
    const kept = new Map();
    const fixed = v({ type: "FIXED", value: "5,00", minQty: 2, scope: "SECTIONS", sections: ["Pizza"] });
    const tiers = { ...fixed, ...pickShape(fixed, "TIERS", kept) };
    expect(tiers.tiers).toHaveLength(2);
    expect(tiers.sections).toEqual(["Pizza"]);
    expect({ ...tiers, ...pickShape(tiers, "FIXED", kept) }).toMatchObject({ value: "5,00", minQty: 2 });
  });
  it("compre e leve pergunta o que se compra; os outros começam na loja toda", () => {
    expect(walk(v(), "BUY").scope).toBe("");
    expect(walk(v(), "GIFT").scope).toBe("");
    expect(walk(v(), "SECOND").scope).toBe("ALL");
    expect(walk(v(), "BUY", "FIXED").scope).toBe("ALL");
    expect(walk(v({ scope: "SECTIONS", sections: ["Pizza"] }), "BUY")).toMatchObject({ scope: "SECTIONS", sections: ["Pizza"] });
    // já escolheu loja toda no Compre e leve: ir para o brinde não pergunta de novo
    expect(walk({ ...walk(v(), "BUY"), scope: "ALL" }, "GIFT").scope).toBe("ALL");
  });
  it("entrega grátis larga a retirada: ninguém usaria", () => {
    expect(walk(v({ type: "FIXED", receive: "PICKUP" }), "DELIVERY").receive).toBe("");
  });
});

describe("busca de itens", () => {
  const items = [
    { id: "1", name: "Suco de uva 500 ml", section: "Sucos", price: 1000 },
    { id: "2", name: "Suco de laranja 500 ml", section: "Bebidas", price: 1000 },
    { id: "3", name: "Suco de uva 1 L", section: "Sucos", price: 1800 },
    { id: "4", name: "Pão de açúcar", section: "Doces", price: 900 },
  ];
  it("acha por pedaços, em qualquer ordem e sem acento", () => {
    expect(findItems(items, "suco 500").map((i) => i.id)).toEqual(["1", "2"]);
    expect(findItems(items, "ACUCAR").map((i) => i.id)).toEqual(["4"]);
    expect(findItems(items, "bebidas suco").map((i) => i.id)).toEqual(["2"]);
    expect(findItems(items, "  ")).toHaveLength(4);
  });
});

describe("condições", () => {
  it("marcar todas as formas que a loja aceita é o mesmo que qualquer uma", () => {
    expect(togglePay([], "PIX", ["PIX", "CASH"])).toEqual(["PIX"]);
    expect(togglePay(["PIX"], "CASH", ["PIX", "CASH"])).toEqual([]);
    expect(togglePay(["CASH"], "PIX", ["PIX", "CARD", "CASH"])).toEqual(["PIX", "CASH"]);
    expect(togglePay(["PIX"], "PIX", ["PIX", "CASH"])).toEqual([]);
    // a loja deixou de aceitar cartão: dá para desmarcar
    expect(togglePay(["PIX", "CARD"], "CARD", ["PIX", "CASH"])).toEqual(["PIX"]);
  });
  it("Mais opções abre quando já há uma condição que vale", () => {
    expect(moreOn(v({ type: "FIXED" }))).toBe(false);
    expect(moreOn(v({ type: "FIXED", minTotal: "50,00" }))).toBe(true);
    expect(moreOn(v({ type: "PERCENT", maxOff: "15,00" }))).toBe(true);
    // teto só em %, e na entrega grátis quem recebe já é o tipo
    expect(moreOn(v({ type: "FIXED", maxOff: "15,00" }))).toBe(false);
    expect(moreOn(v({ type: "DELIVERY", receive: "DELIVERY" }))).toBe(false);
    expect(moreOn(v({ type: "FIXED", payWith: ["PIX"] }))).toBe(true);
  });
});

describe("o que falta para a frase do cliente", () => {
  it("um passo por vez, na ordem da tela", () => {
    expect(nextStep(v())).toBe("Escolha o tipo de promoção");
    const buy = { ...walk(v(), "BUY"), scope: "SECTIONS" as const };
    expect(nextStep(buy)).toBe("Escolha o que o cliente compra");
    expect(nextStep({ ...buy, sections: ["x"] })).toBe("Escolha o que ele leva");
    const got = { ...buy, sections: ["x"], getScope: "ITEMS" as const, getProductIds: ["a"] };
    expect(nextStep(got)).toBe("Diga por quanto ele leva");
    expect(nextStep({ ...got, value: "2,99" })).toBeNull();
    expect(nextStep(v({ type: "TIERS", tiers: [] }))).toBe("Complete as faixas");
    expect(nextStep(v({ type: "FIXED", scope: "ITEMS" }))).toBe("Escolha o que participa");
    expect(nextStep(v({ type: "FIXED" }))).toBe("Diga o desconto");
    expect(nextStep(v({ type: "PRICE" }))).toBe("Diga o preço");
    expect(nextStep(v({ type: "PRICE", value: "20", minQty: 0 }))).toBe("Diga quantos itens");
    expect(nextStep(v({ type: "FIXED", value: "5", minTotal: "abc" }))).toBe("Confira as condições");
  });
});
