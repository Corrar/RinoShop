import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Price } from "@/components/site/bits";
import { SuggestionRow } from "@/components/site/search-box";
import { flavorTerms, keepsOwnPrice, listPrice, packTerms, priceUnit } from "@/lib/list-price";

/* Preço de um produto nas listas (Início, busca, anúncio): os jeitos novos de cobrar aparecem inteiros */

const kg = { unit: "kg", min: 1000, step: 500, weigh: true };
const packs = [
  { id: "qtd", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "m", name: "Meio cento", price: 0 }, { id: "c", name: "Cento", price: 5500 }] },
];
const flavors = [
  { id: "sab", name: "Sabor", role: "flavor", min: 1, max: 1, choices: [{ id: "n", name: "Ninho", price: 0, per: true, tier: "Tradicional" }, { id: "p", name: "Pistache", price: 3000, per: true, tier: "Especial" }] },
];
const p = (over = {}) => ({ price: 6000, promoPrice: null, priceType: "FIXED", options: [], measure: null, ...over });
const text = (over = {}) => {
  const s = listPrice(p(over));
  return renderToStaticMarkup(createElement(Price, s)).replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
};

describe("listPrice", () => {
  it("por kg, com a faixa quando o preço muda pelo sabor", () => {
    expect(listPrice(p({ measure: kg }))).toMatchObject({ price: 6000, unit: "kg" });
    expect(listPrice(p({ measure: kg, options: flavors }))).toMatchObject({ price: 6000, max: 9000, unit: "kg" });
    expect(priceUnit(listPrice(p({ measure: kg })))).toBe("o kg");
  });
  it("por quantidade: a mais barata, com o nome dela", () => {
    expect(listPrice(p({ price: 7500, options: packs }))).toMatchObject({ price: 7500, priceType: "FROM", pack: "o meio cento" });
  });
  it("valor de referência do sob orçamento vai à parte, nunca como preço (nem com medida ou promoção que sobrou)", () => {
    expect(listPrice(p({ priceType: "QUOTE", price: 400, promoPrice: 300, measure: kg }))).toEqual({ price: 0, promoPrice: null, priceType: "QUOTE", about: 400 });
    expect(listPrice(p({ priceType: "QUOTE", price: 0 }))).toEqual({ price: 0, promoPrice: null, priceType: "QUOTE" });
  });
  it("item comum continua igual", () => {
    expect(listPrice(p({ promoPrice: 5000 }))).toEqual({ price: 6000, promoPrice: 5000, priceType: "FIXED" });
    expect(priceUnit(listPrice(p()))).toBeNull();
  });
});

describe("Price (busca e cartões)", () => {
  it("escreve como o cliente lê", () => {
    expect(text()).toBe("R$ 60,00");
    expect(text({ measure: kg })).toBe("R$ 60,00 o kg");
    expect(text({ measure: kg, options: flavors })).toBe("R$ 60,00 a R$ 90,00 o kg");
    expect(text({ price: 7500, options: packs })).toBe("a partir de R$ 75,00 o meio cento");
    expect(text({ measure: kg, promoPrice: 5000 })).toBe("R$ 50,00 o kg R$ 60,00");
    // preço por sabor em promoção: o riscado é a faixa antiga, não só o menor preço
    expect(text({ measure: kg, promoPrice: 5000, options: flavors })).toBe("R$ 50,00 a R$ 80,00 o kg R$ 60,00 a R$ 90,00");
    expect(text({ priceType: "QUOTE", price: 400 })).toBe("Sob orçamento · a partir de R$ 4,00");
    expect(text({ priceType: "QUOTE", price: 0 })).toBe("Sob orçamento");
  });
});

describe("sugestão da busca", () => {
  const row = (over = {}) => {
    const data = { id: "a", name: "Bolo", parts: [{ text: "Bolo", hit: true }], section: "", score: 1, store: { id: "s", slug: "s", name: "Loja", logoUrl: null, brandColor: "#000" }, ...listPrice(p(over)) };
    return renderToStaticMarkup(createElement(SuggestionRow, { item: { kind: "product", data } as never })).replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  };
  it("diz por quanto é o preço", () => {
    expect(row({ measure: kg })).toContain("R$ 60,00 o kg");
    expect(row({ measure: kg, options: flavors })).toContain("a partir de R$ 60,00 o kg");
    expect(row({ price: 7500, options: packs })).toContain("a partir de R$ 75,00 o meio cento");
    expect(row()).toMatch(/R\$ 60,00$/);
    expect(row({ priceType: "QUOTE", price: 400 })).toMatch(/Sob orçamento a partir de R\$ 4,00$/);
    expect(row({ priceType: "QUOTE", price: 0 })).toMatch(/Sob orçamento$/);
  });
});

describe("o que entra na busca", () => {
  it("sabores e materiais sim; tamanhos e adicionais não", () => {
    expect(flavorTerms(flavors)).toEqual(["Ninho", "Pistache"]);
    expect(flavorTerms([{ ...flavors[0], name: "Tamanho" }])).toEqual([]);
    const plain = (name: string) => [{ id: "x", name, min: 0, max: 3, choices: [{ id: "b", name: "Bacon", price: 300 }] }];
    expect(flavorTerms(plain("Adicionais"))).toEqual([]);
    expect(flavorTerms(plain("Escolha os sabores"))).toEqual(["Bacon"]);
  });
  it("a quantidade e o quilo", () => {
    expect(packTerms(packs, null)).toEqual(["Meio cento", "Cento"]);
    expect(packTerms([], kg)).toContain("quilo");
    expect(packTerms([], null)).toEqual([]);
  });
});

describe("importação", () => {
  it("só mexe no preço de quem tem um preço só", () => {
    expect(keepsOwnPrice(p())).toBe(false);
    expect(keepsOwnPrice(p({ measure: kg }))).toBe(true);
    expect(keepsOwnPrice(p({ options: packs }))).toBe(true);
    expect(keepsOwnPrice(p({ options: flavors }))).toBe(true);
    expect(keepsOwnPrice(p({ options: [{ id: "x", name: "Tamanho", min: 1, max: 1, choices: [{ id: "b", name: "P", price: 0 }] }] }))).toBe(false);
  });
});
