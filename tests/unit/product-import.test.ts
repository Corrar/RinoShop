import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductImport } from "@/components/painel/product-import";
import { catalogExamples } from "@/lib/catalog-examples";
import { decodeSheet, importSection, importText, parseProductSheet } from "@/lib/product-import";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

describe("parseProductSheet: coluna de promoção", () => {
  it("sem a coluna, marca que a promoção não veio", () => {
    const { rows } = parseProductSheet("Nome\tPreço\nSuco Natural\t9,00");
    expect(rows[0]).toMatchObject({ price: 900, promoPrice: null, promoGiven: false });
  });
  it("com a coluna vazia, a promoção veio (e é para tirar)", () => {
    const { rows } = parseProductSheet("Nome\tPreço\tPromoção\nSuco Natural\t9,00\t");
    expect(rows[0]).toMatchObject({ promoPrice: null, promoGiven: true });
  });
  it("com a coluna preenchida", () => {
    const { rows } = parseProductSheet("Nome\tPreço\tPromoção\nSuco Natural\t9,00\t7,00");
    expect(rows[0]).toMatchObject({ promoPrice: 700, promoGiven: true });
  });
});

describe("decodeSheet: arquivo salvo pelo Excel", () => {
  const file = (bytes: Buffer) => new Uint8Array(bytes).buffer;
  const read = (bytes: Buffer) => parseProductSheet(decodeSheet(file(bytes)));

  it("CSV do Excel em português (Windows-1252): acentos certos e cabeçalho reconhecido", () => {
    const { rows, issues, hasHeader } = read(Buffer.from("Código;Nome;Preço\n1;Pão de queijo;5,00\n2;Café;4,50", "latin1"));
    expect(hasHeader).toBe(true);
    expect(issues).toEqual([]);
    expect(rows.map((r) => [r.name, r.price])).toEqual([["Pão de queijo", 500], ["Café", 450]]);
  });

  it("aspas curvas e travessão do Windows não viram lixo", () => {
    // 0x93 e 0x94 são as aspas curvas; 0x96, o travessão curto
    expect(decodeSheet(file(Buffer.from([0x93, 0x58, 0x94, 0x20, 0x96, 0x20, 0xe7])))).toBe("“X” – ç");
  });

  it("CSV UTF-8, com e sem a marca do começo", () => {
    for (const mark of ["", "\ufeff"]) {
      const { rows, hasHeader } = read(Buffer.from(`${mark}Nome;Preço\nPão de queijo;5,00`, "utf8"));
      expect(hasHeader).toBe(true);
      expect(rows[0]).toMatchObject({ name: "Pão de queijo", price: 500 });
    }
  });

  it("“Texto Unicode” do Excel (UTF-16)", () => {
    const { rows } = read(Buffer.from("\ufeffNome\tPreço\nPão de queijo\t5,00", "utf16le"));
    expect(rows[0]).toMatchObject({ name: "Pão de queijo", price: 500 });
  });
});

describe("importText: a mensagem depois de salvar", () => {
  const text = (created: number, updated: number, over: { cut?: number; kept?: number; groups?: string[] } = {}, max: number | null = null) => importText({ created, updated, cut: 0, ...over }, max);

  it("itens novos, atualizados e adicionais numa frase só, no singular e no plural", () => {
    expect(text(25, 1)).toBe("Pronto: 25 itens novos e 1 atualizado.");
    expect(text(1, 3)).toBe("Pronto: 1 item novo e 3 atualizados.");
    expect(text(0, 1)).toBe("Pronto: 1 item atualizado.");
    expect(text(0, 2)).toBe("Pronto: 2 itens atualizados.");
    expect(text(25, 1, { groups: ["Carnes", "Molhos"] })).toBe("Pronto: 25 itens novos, 1 atualizado e 2 grupos de adicionais.");
    expect(text(5, 0, { groups: ["Molhos"] })).toBe("Pronto: 5 itens novos e o grupo “Molhos”.");
  });

  it("só adicionais, ou nada", () => {
    expect(text(0, 0, { groups: ["Molhos"] })).toBe("Pronto: o grupo “Molhos” foi salvo.");
    expect(text(0, 0, { groups: ["Molhos", "Carnes"] })).toBe("Pronto: 2 grupos de adicionais salvos.");
    expect(text(0, 0)).toBe("Pronto: nada mudou.");
  });

  it("o que ficou de fora do plano e o que ficou com o preço de antes", () => {
    expect(text(3, 0, { cut: 1, kept: 1 }, 3)).toBe("Pronto: 3 itens novos. 1 ficou de fora pelo limite do seu plano (3 produtos). 1 com preço por quantidade, medida ou sabor ficou com o preço de antes: mude dentro do item.");
    expect(text(3, 0, { cut: 2 }, 3)).toContain("2 ficaram de fora");
  });
});

describe("seção das linhas sem seção", () => {
  it("cardápio é só para comida", () => {
    expect(importSection("food")).toBe("Cardápio");
    for (const kind of ["retail", "fashion", "service"] as const) expect(importSection(kind)).toBe("Catálogo");
  });

  it("a tela já abre com a palavra da loja", () => {
    const html = (kind: "food" | "retail") =>
      renderToStaticMarkup(createElement(ProductImport, { action: async () => null, existing: [], maxProducts: null, storeSlug: "x", kind, examples: catalogExamples({ kind }) }));
    expect(html("retail")).toContain('value="Catálogo"');
    expect(html("food")).toContain('value="Cardápio"');
    // e com a planilha de exemplo do ramo
    expect(html("food")).toContain("X-Burger");
    expect(html("retail")).not.toMatch(/X-Burger|Coca-Cola|Lanches|Bebidas/);
  });
});
