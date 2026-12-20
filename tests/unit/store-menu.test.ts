import { describe, expect, it } from "vitest";
import { HIGHLIGHTS_MAX, menuShelves } from "@/lib/store-menu";

type P = { id: string; featured: boolean; available: boolean; topRank: number | null };
const p = (id: string, o: Partial<P> = {}): P => ({ id, featured: false, available: true, topRank: null, ...o });

describe("menuShelves", () => {
  it("destaques da loja: só os marcados e disponíveis, na ordem da loja", () => {
    const list = [p("a"), p("b", { featured: true }), p("c", { featured: true, available: false }), p("d", { featured: true })];
    const r = menuShelves(list, ["Bebidas"]);
    expect(r.highlights.map((x) => x.id)).toEqual(["b", "d"]);
    expect(r.highlightsLabel).toBe("Destaques");
  });

  it("destaques e mais pedidos aparecem juntos", () => {
    const list = [p("a", { featured: true, topRank: 2 }), p("b", { topRank: 1 }), p("c")];
    const r = menuShelves(list, []);
    expect(r.highlights.map((x) => x.id)).toEqual(["a"]);
    expect(r.top.map((x) => x.id)).toEqual(["b", "a"]);
  });

  it("mais pedidos só com dois ou mais", () => {
    expect(menuShelves([p("a", { topRank: 1 }), p("b")], []).top).toEqual([]);
  });

  it(`no máximo ${HIGHLIGHTS_MAX} destaques`, () => {
    const list = [...Array.from({ length: 12 }, (_, i) => p(`f${i}`, { featured: true })), p("x")];
    expect(menuShelves(list, []).highlights).toHaveLength(HIGHLIGHTS_MAX);
  });

  it("todos marcados como destaque: sem grade repetida", () => {
    expect(menuShelves([p("a", { featured: true }), p("b", { featured: true })], []).highlights).toEqual([]);
  });

  it("com uma seção chamada Destaques, a grade vira Destaques da loja", () => {
    const r = menuShelves([p("a", { featured: true }), p("b")], ["Destaques", "Bebidas"]);
    expect(r.highlightsLabel).toBe("Destaques da loja");
  });
});
