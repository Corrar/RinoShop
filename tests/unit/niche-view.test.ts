import { describe, expect, it } from "vitest";
import { nicheView } from "@/components/painel/niche-search-box";
import { searchNiches, type NicheCategory } from "@/lib/niche-search";

const cats: NicheCategory[] = [
  { id: "c-merc", slug: "mercados", name: "Mercados", keywords: "mercado,supermercado" },
  { id: "c-serv", slug: "servicos", name: "Serviços", keywords: "eletricista,encanador" },
];
const view = (q: string, answer?: Parameters<typeof nicheView>[2]) => nicheView(q, searchNiches(q, cats), answer, cats);

describe("pesquisa de ramo sem resultado: as categorias e “Outro” ficam na tela (ids null)", () => {
  it("não deu para conferir, ou não é um ramo", () => {
    for (const answer of [null, { real: false, name: "", slug: null }]) {
      const v = view("taxidermia", answer);
      expect(v.ids).toBeNull();
      expect(v.message).toContain("“taxidermia”");
    }
    expect(view("taxidermia", null).message).toContain("toque em “Outro”");
  });

  it("texto sem sentido e letra que nenhuma categoria tem", () => {
    expect(view("asdfg")).toMatchObject({ ids: null, message: expect.stringContaining("Não entendemos “asdfg”") });
    expect(view("x")).toMatchObject({ ids: null, message: "Nenhuma categoria com esse nome." });
  });

  it("conferindo, ou com um ramo para usar: a lista espera", () => {
    expect(view("taxidermia")).toMatchObject({ ids: [], loading: true });
    expect(view("taxidermia", { real: true, name: "Taxidermia", slug: null })).toMatchObject({ ids: [], suggestion: "Taxidermia", message: null });
  });

  it("achou a categoria: só ela", () => {
    expect(view("mercad")).toMatchObject({ ids: ["c-merc"], message: null });
    expect(view("taxidermia", { real: true, name: "Taxidermia", slug: "servicos" })).toMatchObject({ ids: ["c-serv"], note: "Taxidermia fica em Serviços." });
    expect(view(" ")).toMatchObject({ ids: null, message: null, loading: false });
  });
});
