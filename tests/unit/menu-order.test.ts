import { describe, expect, it } from "vitest";
import { groupBySection, hiddenByPlan, renumber } from "@/lib/menu-order";

const p = (id: string, section: string, sortOrder: number) => ({ id, section, sortOrder });

describe("seções na ordem da vitrine", () => {
  it("a seção do produto de menor ordem vem primeiro (não é ordem alfabética)", () => {
    const g = groupBySection([p("a", "Bebidas", 5), p("b", "Lanches", 1), p("c", "Bebidas", 2), p("d", "Açaí", 9)]);
    expect(g.map((s) => s.section)).toEqual(["Lanches", "Bebidas", "Açaí"]);
    expect(g[1].items.map((i) => i.id)).toEqual(["c", "a"]);
  });

  it("produto sem seção cai em Outros; espaços sobrando não criam seção nova", () => {
    const g = groupBySection([p("a", "", 0), p("b", "  Doces ", 1), p("c", "Doces", 2)]);
    expect(g.map((s) => [s.section, s.items.length])).toEqual([
      ["Outros", 1],
      ["Doces", 2],
    ]);
  });

  it("empate na ordem mantém a sequência recebida (a consulta já desempata por data)", () => {
    const g = groupBySection([p("x", "A", 0), p("y", "A", 0), p("z", "A", 0)]);
    expect(g[0].items.map((i) => i.id)).toEqual(["x", "y", "z"]);
  });
});

describe("numeração nova a partir da ordem escolhida", () => {
  const current = [p("a", "Lanches", 0), p("b", "Lanches", 1), p("c", "Bebidas", 2), p("d", "Bebidas", 3)];

  it("numera na sequência pedida", () => {
    expect(renumber(current, ["c", "d", "b", "a"])).toEqual([
      { id: "c", sortOrder: 0 },
      { id: "d", sortOrder: 1 },
      { id: "b", sortOrder: 2 },
      { id: "a", sortOrder: 3 },
    ]);
  });

  it("ignora id que não é da loja e id repetido", () => {
    expect(renumber(current, ["zzz", "b", "b", "a", "c", "d"]).map((r) => r.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("produto que não veio na lista (criado em outra aba) vai para o fim da própria seção", () => {
    expect(renumber(current, ["d", "a"]).map((r) => r.id)).toEqual(["d", "c", "a", "b"]);
  });

  it("seção inteira que não veio na lista fica no fim do cardápio", () => {
    const withNew = [...current, p("e", "Sobremesas", 0)];
    expect(renumber(withNew, ["c", "d", "a", "b"]).map((r) => r.id)).toEqual(["c", "d", "a", "b", "e"]);
  });

  it("produtos da mesma seção ficam juntos mesmo se a lista vier embaralhada", () => {
    // a vitrine monta a seção na primeira vez que ela aparece: seção picada confundiria a ordem
    const r = renumber(current, ["a", "c", "b", "d"]);
    expect(r.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("produtos fora da loja pelo limite do plano", () => {
  // vitrine: A1(0) B1(1) A2(2); organizador agrupa A:[A1, A2] B:[B1]
  const raw = ["A1", "B1", "A2"];
  const grouped = ["A1", "A2", "B1"];

  it("sem mexer na ordem: marca o que a vitrine esconde hoje (ordem gravada)", () => {
    expect([...hiddenByPlan({ raw, shown: grouped, limit: 2, dirty: false })]).toEqual(["A2"]);
  });

  it("depois de mexer: marca o que ficará de fora ao salvar (ordem da tela)", () => {
    expect([...hiddenByPlan({ raw, shown: grouped, limit: 2, dirty: true })]).toEqual(["B1"]);
  });

  it("sem limite: ninguém fica de fora", () => {
    expect(hiddenByPlan({ raw, shown: grouped, limit: null, dirty: false }).size).toBe(0);
  });
});
