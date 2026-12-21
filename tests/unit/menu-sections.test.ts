import { describe, expect, it } from "vitest";
import { addSection, cleanSectionName, moveItems, removeEmptySection, renameSection, sectionChanges } from "@/lib/menu-order";

const g = (section: string, ...ids: string[]) => ({ section, items: ids.map((id) => ({ id })) });

describe("cleanSectionName", () => {
  it("tira espaços sobrando", () => {
    expect(cleanSectionName("  Açaí   no  copo ")).toBe("Açaí no copo");
  });
  it("vazio não vale", () => {
    expect(cleanSectionName("   ")).toBeNull();
    expect(cleanSectionName(undefined)).toBeNull();
  });
  it("corta em 40 caracteres", () => {
    expect(cleanSectionName("x".repeat(60))).toHaveLength(40);
  });
});

describe("renameSection", () => {
  it("renomeia mantendo a posição e os produtos", () => {
    const r = renameSection([g("Lanches", "a"), g("Bebidas", "b", "c")], "Bebidas", "Drinks");
    expect(r.map((s) => s.section)).toEqual(["Lanches", "Drinks"]);
    expect(r[1].items.map((i) => i.id)).toEqual(["b", "c"]);
  });

  it("nome de outra seção junta as duas onde a outra estava", () => {
    const r = renameSection([g("Lanches", "a"), g("Bebidas", "b"), g("Sucos", "c")], "Sucos", "Bebidas");
    expect(r.map((s) => [s.section, s.items.map((i) => i.id)])).toEqual([
      ["Lanches", ["a"]],
      ["Bebidas", ["b", "c"]],
    ]);
  });

  it("nome inválido não muda nada", () => {
    const groups = [g("Lanches", "a")];
    expect(renameSection(groups, "Lanches", "  ")).toBe(groups);
  });
});

describe("sectionChanges", () => {
  it("lista só os produtos que mudaram de seção", () => {
    const before = [g("Lanches", "a"), g("Bebidas", "b", "c")];
    const after = renameSection(before, "Bebidas", "Drinks");
    expect(sectionChanges(before, after)).toEqual({ b: "Drinks", c: "Drinks" });
  });
});

describe("addSection", () => {
  const groups = [
    { section: "Lanches", items: [{ id: "a" }] },
    { section: "Bebidas", items: [{ id: "b" }] },
  ];

  it("cria a seção vazia no começo ou no fim, com o nome limpo", () => {
    expect(addSection(groups, "  Sobremesas ", "start").map((g) => [g.section, g.items.length])).toEqual([
      ["Sobremesas", 0],
      ["Lanches", 1],
      ["Bebidas", 1],
    ]);
    expect(addSection(groups, "Combos", "end").at(-1)).toEqual({ section: "Combos", items: [] });
  });

  it("nome vazio ou de seção que já existe não cria nada", () => {
    expect(addSection(groups, "   ", "end")).toBe(groups);
    expect(addSection(groups, "Bebidas", "start")).toBe(groups);
  });
});

describe("moveItems", () => {
  const groups = [
    { section: "Lanches", items: [{ id: "a" }, { id: "b" }] },
    { section: "Bebidas", items: [{ id: "c" }] },
    { section: "Combos", items: [] as { id: string }[] },
  ];

  it("leva os produtos para o fim da seção escolhida, na ordem em que estavam", () => {
    const out = moveItems(groups, ["c", "a"], "Combos");
    expect(out.map((g) => [g.section, g.items.map((i) => i.id)])).toEqual([
      ["Lanches", ["b"]],
      ["Bebidas", []],
      ["Combos", ["a", "c"]],
    ]);
    // a troca de seção vai para o servidor como qualquer outra
    expect(sectionChanges(groups, out)).toEqual({ a: "Combos", c: "Combos" });
  });

  it("seção que não existe ou produto que já está nela não muda nada", () => {
    expect(moveItems(groups, ["a"], "Nada")).toBe(groups);
    expect(moveItems(groups, ["c"], "Bebidas").map((g) => g.items.map((i) => i.id))).toEqual([["a", "b"], ["c"], []]);
  });
});

describe("removeEmptySection", () => {
  it("só tira seção sem produtos", () => {
    const groups = [
      { section: "Lanches", items: [{ id: "a" }] },
      { section: "Combos", items: [] as { id: string }[] },
    ];
    expect(removeEmptySection(groups, "Combos").map((g) => g.section)).toEqual(["Lanches"]);
    expect(removeEmptySection(groups, "Lanches")).toBe(groups);
  });
});
