import { describe, expect, it } from "vitest";
import { fitSize, mergeRows, repeatedNames, rowIssue } from "@/lib/product-photo/client";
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
  it("junta a leitura nova na lista atual sem repetir nome e com chaves novas", () => {
    const cur = [row({ key: "r0", name: "X-Burger", price: "20,00" })];
    const out = mergeRows(cur, [row({ key: "r0", name: "x-burger", price: "1" }), row({ key: "r1", name: "Suco" })], 2);
    expect(out.map((r) => [r.key, r.name, r.price])).toEqual([
      ["r0", "X-Burger", "20,00"],
      ["b2r1", "Suco", "18,90"],
    ]);
  });
});

describe("repeatedNames", () => {
  it("acha nomes repetidos sem caixa e acento", () => {
    expect([...repeatedNames([row({ name: "Pão" }), row({ key: "r1", name: "pao " }), row({ key: "r2", name: "Bolo" })])]).toEqual(["pao"]);
  });
});

describe("groupRows", () => {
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
