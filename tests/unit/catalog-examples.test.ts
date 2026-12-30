/** Exemplos e atalhos de Produtos: cada ramo vê os seus, e loja de roupa não vê texto de lanchonete. */
import { describe, expect, it } from "vitest";
import { catalogExamples, sheetExample, type CatalogExamples } from "@/lib/catalog-examples";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { parseProductSheet } from "@/lib/product-import";
import { SERVICE_KINDS } from "@/lib/service-kinds";
import { photoListWord, storeKind } from "@/lib/verticals";

const SHOPS = ["moda", "calcados", "farmacias", "pet", "automotivo", "mercados", "casa-e-construcao", "eletronicos", "agro", "presentes", "outros"];
const FOOD_WORDS = /salada|burger|ingrediente|carne,|borda|bacon|cheddar|lanche|batata|refrigerante|bebida|sobremesa|coca|vegano|glúten|almoço|café/i;
const of = (slug: string) => catalogExamples({ kind: storeKind(slug), categorySlug: slug });
const labels = (e: CatalogExamples) => e.presets.map((p) => p.label);

describe("catalogExamples", () => {
  it("comida continua com os exemplos de comida", () => {
    const e = of("lanches");
    expect(e.name).toBe("X-Salada artesanal");
    expect(labels(e)).toEqual(["Sabor", "Ponto da carne", "Tamanho", "Adicionais"]);
  });

  it("doces: fala de bolo e de sabor, não de lanche", () => {
    const e = of("acai-e-doces");
    expect(e.name).toBe("Bolo de brigadeiro");
    expect(labels(e)).toEqual(["Sabor", "Tamanho", "Adicionais"]);
    expect(JSON.stringify(e)).not.toMatch(/salada|burger|carne|bacon|cheddar|batata/i);
    expect(parseProductSheet(sheetExample(e), "Doces").rows).toHaveLength(2);
  });

  it("roupa: tamanho e cor", () => {
    const e = of("moda");
    expect(labels(e)).toEqual(["Tamanho", "Cor"]);
    expect(e.presets[0].choices).toEqual(["P", "M", "G", "GG"]);
  });

  it("calçado usa a numeração, não P, M e G", () => {
    expect(of("calcados").presets[0].choices).toContain("38");
  });

  it("nenhum ramo que não é comida fala de comida", () => {
    // sabor de ração é do pet mesmo; o resto da frase não pode ser de lanchonete
    for (const slug of SHOPS) expect(JSON.stringify(of(slug)), slug).not.toMatch(FOOD_WORDS);
    for (const k of SERVICE_KINDS) expect(JSON.stringify(catalogExamples({ kind: "service", categorySlug: "servicos", serviceKind: k.id })), k.id).not.toMatch(FOOD_WORDS);
  });

  it("serviço: o exemplo é do ramo da loja, não sempre lavagem de carro", () => {
    expect(catalogExamples({ kind: "service", categorySlug: "beleza", serviceKind: "beauty" }).name).toBe("Corte masculino");
    expect(catalogExamples({ kind: "service", categorySlug: "automotivo", serviceKind: "auto" }).name).toMatch(/^Lavagem/);
  });

  it("saúde não fala de pet, carro nem instalação", () => {
    const e = JSON.stringify(catalogExamples({ kind: "service", categorySlug: "saude", serviceKind: "health" }));
    expect(e).not.toMatch(/pet\b|carro|veículo|cabelo|suporte|instalad/i);
  });

  it("ramo desconhecido cai no exemplo neutro", () => {
    expect(catalogExamples({ kind: "retail", categorySlug: null })).toEqual(of("outros"));
    expect(catalogExamples({ kind: "retail", categorySlug: "constructor" })).toEqual(of("outros"));
  });

  it("os atalhos cabem no limite de opções", () => {
    for (const slug of [...SHOPS, "lanches"]) for (const p of of(slug).presets) expect(p.choices.length).toBeLessThanOrEqual(MAX_OPTION_CHOICES);
  });

  it("a planilha de exemplo de todo ramo é lida sem nenhum problema", () => {
    const all = [...[...SHOPS, "lanches"].map(of), ...SERVICE_KINDS.map((k) => catalogExamples({ kind: "service", serviceKind: k.id }))];
    for (const e of all) {
      const r = parseProductSheet(sheetExample(e));
      expect(r.issues, e.name).toEqual([]);
      expect(r.hasHeader).toBe(true);
      expect(r.rows.length, e.name).toBe(e.sheet.length);
      expect(r.rows.length).toBeGreaterThan(0);
    }
  });
});

describe("photoListWord", () => {
  it("só comida tem cardápio para fotografar", () => {
    expect(photoListWord("food")).toBe("cardápio");
    for (const k of ["fashion", "service", "retail"] as const) expect(photoListWord(k)).toBe("tabela de preços");
  });
});
