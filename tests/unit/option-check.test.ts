import { describe, expect, it } from "vitest";
import { MAX_OPTION_PRICE, parseOptionGroups } from "@/lib/cart";
import { MAX_MONEY_CENTS, money } from "@/lib/format";
import { optionPriceError } from "@/lib/option-check";

const group = (choices: Record<string, unknown>[], name = "Memória") => [{ id: "g", name, min: 1, max: 1, choices: choices.map((c, i) => ({ id: `c${i}`, ...c })) }];

describe("preço extra da opção", () => {
  it("aceita até o mesmo valor do preço do produto", () => {
    expect(MAX_OPTION_PRICE).toBe(MAX_MONEY_CENTS);
    const sent = group([{ name: "128 GB", price: 0 }, { name: "256 GB", price: 650_00 }]);
    expect(parseOptionGroups(sent)[0].choices.map((c) => [c.name, c.price])).toEqual([["128 GB", 0], ["256 GB", 650_00]]);
    expect(optionPriceError(sent)).toBeNull();
  });

  it("acima do máximo: diz qual opção", () => {
    expect(optionPriceError(group([{ name: "Sim", price: 0 }, { name: "Ouro", price: MAX_OPTION_PRICE + 1 }]))).toBe(`Opção “Ouro”: o preço extra passa de ${money(MAX_OPTION_PRICE)}.`);
  });

  it("preço que a tela não conseguiu ler chega vazio: não vira grátis", () => {
    const sent = JSON.parse(JSON.stringify(group([{ name: "Borda", price: Number.NaN }])));
    expect(sent[0].choices[0].price).toBeNull();
    expect(optionPriceError(sent)).toBe("Opção “Borda”: preço extra inválido. Use o formato 12,50.");
    expect(optionPriceError(group([{ name: "Borda", price: -1 }]))).toContain("“Borda”");
    expect(optionPriceError(group([{ name: "Borda", price: 1.5 }]))).toContain("“Borda”");
  });

  it("opção ou grupo sem nome não é salvo de propósito: não reclama do preço", () => {
    expect(optionPriceError(group([{ name: "  ", price: null }, { name: "Bacon", price: 300 }]))).toBeNull();
    expect(optionPriceError(group([{ name: "Bacon", price: null }], " "))).toBeNull();
  });

  it("preço de cada quantidade no sabor: inválido, alto demais ou faltando", () => {
    const pack = { id: "q", name: "Quantidade", role: "pack", choices: [{ id: "c50", name: "Meio cento", price: 0 }, { id: "c100", name: "Cento", price: 0 }] };
    const flavor = (by: unknown) => [{ id: "s", name: "Sabor", role: "flavor", choices: [{ id: "a", name: "Churros", price: 0, by }] }, pack];
    expect(optionPriceError(flavor({ c50: 0, c100: 8000 }))).toBeNull();
    expect(optionPriceError(flavor({ c50: 0, c100: null }))).toBe("Opção “Churros”: preço inválido em Cento. Use o formato 12,50.");
    expect(optionPriceError(flavor({ c50: 0 }))).toBe("Opção “Churros”: preço inválido em Cento. Use o formato 12,50.");
    expect(optionPriceError(flavor({ c50: 0, c100: MAX_OPTION_PRICE + 1 }))).toBe(`Opção “Churros”: o preço em Cento passa de ${money(MAX_OPTION_PRICE)}.`);
    expect(optionPriceError(flavor("x"))).toContain("“Churros”");
    expect(optionPriceError(flavor(undefined))).toBeNull();
  });

  it("sem opções ou com lixo, nada a dizer", () => {
    for (const v of [[], null, "x", [null, 3, { name: "G" }, { name: "G", choices: [null, 4] }]]) expect(optionPriceError(v)).toBeNull();
  });
});
