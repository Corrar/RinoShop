import { describe, expect, it } from "vitest";
import { MENU_READY, MENU_READY_BIG, countForSale, menuFirst, onRequestLeft } from "@/lib/store-review/on-request";

describe("loja sob consulta: o que vem primeiro na página", () => {
  const shop = { catalogOnRequest: true, categories: ["lanches"] };
  it("dez itens à venda ou mais: o cardápio", () => {
    expect(menuFirst(shop, MENU_READY)).toBe(true);
    expect(menuFirst(shop, MENU_READY - 1)).toBe(false);
    expect(menuFirst(shop, 0)).toBe(false);
  });
  it("sem a chave ligada, a decisão não se aplica", () => expect(menuFirst({ ...shop, catalogOnRequest: false }, 50)).toBe(false));
  it("farmácia fica como sempre, também na segunda categoria", () => {
    expect(menuFirst({ ...shop, categories: ["farmacias"] }, 80)).toBe(false);
    expect(menuFirst({ ...shop, categories: ["mercados", "farmacias"] }, 80)).toBe(false);
  });
  it("esgotado e remédio com receita não contam", () => {
    const on = { available: true, requiresPrescription: false };
    expect(countForSale([on, on, { ...on, available: false }, { ...on, requiresPrescription: true }])).toBe(2);
  });
});

describe("a chave ficou ligada sem precisar?", () => {
  it("mercado e afins ligam de propósito: só avisa com muita coisa cadastrada", () => {
    expect(onRequestLeft({ catalogOnRequest: true, categories: ["lanches"] }, MENU_READY)).toBe(true);
    expect(onRequestLeft({ catalogOnRequest: true, categories: ["mercados"] }, MENU_READY_BIG - 1)).toBe(false);
    expect(onRequestLeft({ catalogOnRequest: true, categories: ["mercados"] }, MENU_READY_BIG)).toBe(true);
    expect(onRequestLeft({ catalogOnRequest: true, categories: ["farmacias"] }, 500)).toBe(false);
    expect(onRequestLeft({ catalogOnRequest: false, categories: ["lanches"] }, 50)).toBe(false);
  });
});
