import { describe, expect, it } from "vitest";
import { ON_REQUEST_SUGGESTED, listItems, listMessage, LIST_MAX_ITEMS } from "@/lib/catalog-mode";

describe("ON_REQUEST_SUGGESTED: ramos com muitos itens já vêm com 'sob consulta' sugerido", () => {
  it("inclui mercado e farmácia", () => {
    expect(ON_REQUEST_SUGGESTED.has("mercados")).toBe(true);
    expect(ON_REQUEST_SUGGESTED.has("farmacias")).toBe(true);
  });
  it("não inclui restaurante (cardápio curto)", () => {
    expect(ON_REQUEST_SUGGESTED.has("restaurantes")).toBe(false);
  });
});

describe("listItems: a lista do cliente vira itens limpos", () => {
  it("separa por linha e por vírgula ou ponto e vírgula", () => {
    expect(listItems("2 leite integral, 1 kg arroz\npão francês; café")).toEqual(["2 leite integral", "1 kg arroz", "pão francês", "café"]);
  });
  it("tira marcadores, espaços sobrando e linhas vazias", () => {
    expect(listItems("- sabão em pó\n\n•  detergente  \n* esponja\n  ")).toEqual(["sabão em pó", "detergente", "esponja"]);
  });
  it("mantém vírgula decimal de quantidade (1,5 kg)", () => {
    expect(listItems("1,5 kg de carne moída, 2 tomates")).toEqual(["1,5 kg de carne moída", "2 tomates"]);
  });
  it(`limita a ${LIST_MAX_ITEMS} itens e corta item enorme`, () => {
    const many = Array.from({ length: LIST_MAX_ITEMS + 10 }, (_, i) => `item ${i}`).join("\n");
    expect(listItems(many)).toHaveLength(LIST_MAX_ITEMS);
    expect(listItems("x".repeat(500))[0].length).toBeLessThanOrEqual(120);
  });
  it("lista vazia ou só espaços não tem itens", () => {
    expect(listItems("  \n , ; ")).toEqual([]);
  });
});

describe("listMessage: texto que vai para o WhatsApp da loja", () => {
  it("cumprimenta a loja pelo nome, cita o Vitraa e lista os itens com marcador", () => {
    expect(listMessage("Mercado Bom Preço", "arroz\nfeijão")).toBe(
      "Olá, Mercado Bom Preço! Vi vocês no Vitraa. Vocês têm estes itens?\n\n• arroz\n• feijão",
    );
  });
  it("sem lista, só pergunta o que tem", () => {
    expect(listMessage("Farmácia Central", "  ")).toBe("Olá, Farmácia Central! Vi vocês no Vitraa. Gostaria de saber se vocês têm um produto.");
  });
});
