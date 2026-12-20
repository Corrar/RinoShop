import { describe, expect, it } from "vitest";
import { cleanSectionName, renameSection, sectionChanges } from "@/lib/menu-order";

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
