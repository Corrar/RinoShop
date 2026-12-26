import { describe, expect, it } from "vitest";
import { fitSize, mergeRows, repeatedKeys, rowIssue } from "@/lib/product-photo/client";
import { groupRows } from "@/components/painel/photo-groups";
import type { PhotoRow } from "@/lib/product-photo/rows";

const row = (over: Partial<PhotoRow> = {}): PhotoRow => ({
  key: "r0",
  name: "X-Burger",
  price: "18,90",
  priceType: "FIXED",
  description: "",
  section: "Lanches",
  unsure: false,
  ...over,
});

describe("fitSize", () => {
  it("reduz o lado maior a 1568 px mantendo a proporção e nunca aumenta", () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 1568, h: 1176 });
    expect(fitSize(3000, 4000)).toEqual({ w: 1176, h: 1568 });
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
  });
});

describe("rowIssue", () => {
  it("aponta o que falta em cada linha", () => {
    expect(rowIssue(row({ price: "" }))).toBe("Falta o preço");
    expect(rowIssue(row({ price: "abc" }))).toBe("Preço inválido");
    expect(rowIssue(row({ price: "0" }))).toBe("Preço inválido");
    expect(rowIssue(row({ price: "2.000.000,00" }))).toBe("Preço inválido");
    expect(rowIssue(row({ name: " A " }))).toBe("Nome curto");
    expect(rowIssue(row())).toBeNull();
  });
});

describe("mergeRows", () => {
  const lista = (rows: PhotoRow[]) => rows.map((r) => [r.key, r.name, r.price]);

  it("junta a leitura nova na lista atual sem repetir produto e com chaves novas", () => {
    const cur = [row({ key: "r0", name: "X-Burger", price: "20,00" })];
    const out = mergeRows(cur, [row({ key: "r0", name: "x-burger", price: "1" }), row({ key: "r1", name: "Suco" })]);
    expect(lista(out)).toEqual([
      ["r0", "X-Burger", "20,00"],
      ["b1r1", "Suco", "18,90"],
    ]);
  });

  it("segunda leitura com o mesmo nome em outra seção: os dois ficam, e o novo leva a seção no nome", () => {
    const pizzas = ["Calabresa", "Frango"].map((name, i) => row({ key: `r${i}`, name, section: "Pizzas", price: "45,00" }));
    const esfihas = ["Calabresa", "Frango"].map((name, i) => row({ key: `r${i}`, name, section: "Esfihas", price: "6,00" }));
    const out = mergeRows(mergeRows([], pizzas), esfihas);
    expect(out.map((r) => [r.name, r.section, r.price])).toEqual([
      ["Calabresa", "Pizzas", "45,00"],
      ["Frango", "Pizzas", "45,00"],
      ["Calabresa (Esfihas)", "Esfihas", "6,00"],
      ["Frango (Esfihas)", "Esfihas", "6,00"],
    ]);
    // a mesma página lida outra vez não repete
    expect(mergeRows(out, esfihas)).toHaveLength(4);
  });

  it("a foto nova não mostra a seção: mesmo preço é o mesmo produto; preço diferente fica na lista para conferir", () => {
    const cur = [row({ name: "Calabresa", section: "Pizzas", price: "45,00" })];
    expect(mergeRows(cur, [row({ name: "Calabresa", section: "Cardápio", price: "45,00" })])).toHaveLength(1);
    expect(mergeRows(cur, [row({ name: "Calabresa", section: "Cardápio", price: "" })])).toHaveLength(1);
    expect(mergeRows(cur, [row({ name: "Calabresa", section: "Cardápio", price: "6,00" })]).map((r) => r.name)).toEqual(["Calabresa", "Calabresa (Cardápio)"]);
  });

  it("lista recuperada do rascunho: a leitura nova não repete as chaves dela", () => {
    const guardada = mergeRows([], [row({ key: "r0", name: "Bolo" }), row({ key: "r1", name: "Torta" })]);
    const out = mergeRows(guardada, [row({ key: "r0", name: "Pudim" }), row({ key: "r1", name: "Pavê" })]);
    expect(new Set(out.map((r) => r.key)).size).toBe(4);
  });
});

describe("repeatedKeys", () => {
  it("acha o que aparece mais de uma vez", () => {
    expect([...repeatedKeys(["pao", "bolo", "pao", "pao"])]).toEqual(["pao"]);
  });
});

describe("groupRows", () => {
  it("linha sem seção numa loja que não é de comida fica em Catálogo", () => {
    expect(groupRows([{ key: "a", section: "" }] as PhotoRow[], null, "Catálogo").map(([s]) => s)).toEqual(["Catálogo"]);
  });

  const rows = [row({ key: "a", section: "Lanches" }), row({ key: "b", section: "" }), row({ key: "c", section: "Lanches " })];
  it("agrupa pela seção; em branco cai em Cardápio", () => {
    expect(groupRows(rows, null).map(([s, l]) => [s, l.map((r) => r.key)])).toEqual([["Lanches", ["a", "c"]], ["Cardápio", ["b"]]]);
  });
  it("a linha em edição fica no grupo onde estava até sair dela", () => {
    const typing = rows.map((r) => (r.key === "b" ? { ...r, section: "Be" } : r));
    const held = groupRows(typing, { key: "b", section: "" });
    expect(held.map(([s]) => s)).toEqual(["Lanches", "Cardápio"]);
    // o texto digitado já está na linha: salvar no meio grava o que está na tela
    expect(held[1][1][0].section).toBe("Be");
    expect(groupRows(typing, null).map(([s]) => s)).toEqual(["Lanches", "Be"]);
  });
});
