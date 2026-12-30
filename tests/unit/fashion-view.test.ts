/** A vitrine da loja de roupa: prateleiras do topo, busca com tamanho e cor, filtro, vendidas e parecidas (lib/fashion-view.ts). */
import { describe, expect, it } from "vitest";
import { MAX_SOLD, arrangePieces, colorsOf, fashionMenu, filterPieces, pieceLink, similarPieces, sizesText, variantTerms } from "@/lib/fashion-view";
import { axisGroup } from "@/lib/variants";
import type { MenuProduct } from "@/components/site/store/types";

const NOW = Date.parse("2026-12-29T15:00:00Z");
const ago = (days: number) => NOW - days * 86_400_000;
const idOf = (name = "") => name.toLowerCase().replace("ú", "u");
const choice = (name: string) => ({ id: idOf(name), name });
/** grade: { "P": 1, "M/Azul": 2 } */
const grid = (q: Record<string, number>) => {
  const keys = Object.keys(q).map((k) => k.split("/"));
  const names = (i: number) => [...new Set(keys.map((k) => k[i]).filter(Boolean))];
  const options = [axisGroup("size", names(0).map(choice)), ...(names(1).length ? [axisGroup("color", names(1).map(choice))] : [])];
  const variants = Object.entries(q).map(([k, n]) => ({ s: idOf(k.split("/")[0]), c: idOf(k.split("/")[1]), q: n }));
  const stock = variants.reduce((n, v) => n + v.q, 0);
  return { options, variants, stock, available: stock > 0 };
};
const piece = (id: string, o: Partial<MenuProduct> = {}): MenuProduct => ({
  id, name: id, description: "", price: 1000, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "Vestidos", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "👗", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false, createdAt: ago(60), ...o,
});
const ids = (l: { id: string }[]) => l.map((p) => p.id);

describe("prateleiras do topo", () => {
  it("destaques e mais pedidos não repetem o que já está em Novidades; a seção continua completa", () => {
    const list = [
      piece("velha", { featured: true, topRank: 2 }),
      piece("nova", { createdAt: ago(1), featured: true, topRank: 1 }),
      piece("b", { topRank: 3 }),
      piece("c"),
    ];
    const m = fashionMenu(list, NOW);
    expect(ids(m.news)).toEqual(["nova"]);
    expect(ids(m.highlights)).toEqual(["velha"]);
    expect(ids(m.top)).toEqual(["velha", "b"]);
    expect(ids(m.sections[0].items)).toEqual(["velha", "nova", "b", "c"]);
  });
  it("sobrou um só em Mais pedidos: a prateleira não aparece", () => {
    expect(fashionMenu([piece("a", { topRank: 1, createdAt: ago(1) }), piece("b", { topRank: 2 })], NOW).top).toEqual([]);
  });
  it("peça vendida não entra em lugar nenhum, e a seção que ficou vazia some", () => {
    const m = fashionMenu([piece("a"), piece("b", { stock: 0 }), piece("c", { available: false, section: "Saias", featured: true, topRank: 1 })], NOW);
    expect(m.sections.map((s) => [s.label, ids(s.items)])).toEqual([["Vestidos", ["a"]]]);
    expect(m.count).toBe(1);
    expect([m.highlights, m.top]).toEqual([[], []]);
  });
});

describe("busca dentro da loja", () => {
  const list = [
    piece("vestido", { name: "Vestido longo", description: "Do P ao GG", ...grid({ "P/Azul": 1, "M/Azul": 0, "M/Preto": 1 }) }),
    piece("camiseta", { name: "Camiseta", section: "Blusas", ...grid({ "M/Branco": 1, "GG/Azul": 0 }) }),
    piece("bolsa", { name: "Bolsa preta", section: "Acessórios" }),
  ];
  const find = (q: string, size: string | null = null) => ids(filterPieces(list, q, size));
  it("acha pelo nome, pela seção e pela cor que tem unidade, em qualquer gênero", () => {
    expect(find("vestido")).toEqual(["vestido"]);
    expect(find("blusas")).toEqual(["camiseta"]);
    expect(find("azul")).toEqual(["vestido"]);
    expect(find("camiseta branca")).toEqual(["camiseta"]);
    expect(find("pret")).toEqual(["vestido", "bolsa"]);
  });
  it("o tamanho escrito vale o tamanho que tem, não uma letra no meio do texto", () => {
    expect(find("p")).toEqual(["vestido"]);
    expect(find("vestido m")).toEqual(["vestido"]);
    expect(find("tamanho m")).toEqual(["vestido", "camiseta"]);
    // a descrição promete GG, mas não há unidade
    expect(find("gg")).toEqual([]);
  });
  it("junta com o filtro de tamanho", () => {
    expect(find("", "P")).toEqual(["vestido"]);
    expect(find("azul", "M")).toEqual(["vestido"]);
    expect(find("camiseta", "P")).toEqual([]);
    expect(find("")).toHaveLength(3);
  });
});

describe("tamanhos da peça", () => {
  it("só os que têm unidade, na ordem de vestir", () => {
    expect(sizesText(piece("a", grid({ G: 1, M: 0, P: 2 })))).toBe("P · G");
    expect(sizesText(piece("a", grid({ Único: 1 })))).toBe("Tamanho único");
    expect(sizesText(piece("a"))).toBe("");
  });
  it("cores com unidade", () => {
    expect(colorsOf(piece("a", grid({ "P/Azul": 0, "P/Preto": 1 })))).toEqual(["Preto"]);
  });
  it("palavras para a busca do app: cor e tamanho de mais de uma letra, sem repetir", () => {
    const { options, variants } = grid({ "P/Azul": 1, "GG/Azul": 1, "38/Preto": 0 });
    expect(variantTerms({ options, variants, available: true, stock: 2 })).toEqual(["Azul", "GG"]);
    expect(variantTerms({ options, variants, available: false, stock: 0 })).toEqual([]);
  });
});

describe("a lista que vai para o aparelho", () => {
  it("a mais nova vem primeiro na seção, e a vendida vai sem o que só serve para vender", () => {
    const sold = piece("vendida", { description: "Tecido leve", createdAt: ago(5), ...grid({ P: 0 }) });
    const out = arrangePieces([piece("a", { createdAt: ago(9) }), sold, piece("b", { createdAt: ago(1), section: "Vestidos" }), piece("s", { createdAt: ago(0), section: "Saias" })]);
    expect(ids(out)).toEqual(["b", "a", "s", "vendida"]);
    expect(out[3]).toMatchObject({ description: "", options: [], available: false, variants: sold.variants });
  });
  it("com muita peça vendida, vão só as últimas", () => {
    const many = Array.from({ length: MAX_SOLD + 20 }, (_, i) => piece(`v${i}`, { stock: 0, createdAt: ago(i) }));
    const out = ids(arrangePieces([piece("tem", { createdAt: ago(300) }), ...many]));
    expect(out).toHaveLength(MAX_SOLD + 1);
    expect(out).toContain("v0");
    expect(out).not.toContain(`v${MAX_SOLD + 5}`);
  });
});

describe("link direto para peça vendida", () => {
  const list = [piece("longo", { price: 15000, stock: 0 }), piece("saia", { section: "Saias" }), piece("caro", { price: 30000 }), piece("perto", { price: 14000 }), piece("sumiu", { available: false })];
  it("parecidas: a mesma seção e o preço mais próximo primeiro, sem ela mesma nem as vendidas", () => {
    expect(ids(similarPieces(list[0], list))).toEqual(["perto", "caro", "saia"]);
  });
  it("peça que saiu da lista: mostra as mais novas", () => {
    expect(ids(similarPieces(null, [piece("a"), piece("b", { createdAt: ago(2) })]))).toEqual(["b", "a"]);
  });
  it("só o link de peça que não dá para comprar", () => {
    expect([pieceLink(list, "longo"), pieceLink(list, "nunca-existiu"), pieceLink(list, "saia")]).toEqual(["sold", "sold", "open"]);
  });
});

describe("kit em que o cliente monta cada um", () => {
  const each = (n: number) => [
    { id: `m${n}-tam`, name: `Camiseta ${n}: Tamanho`, unit: `Camiseta ${n}`, min: 1, max: 1, choices: ["P", "M"].map((x) => ({ id: `m${n}-${x.toLowerCase()}`, name: x, price: 0 })) },
    { id: `m${n}-cor`, name: `Camiseta ${n}: Cor`, unit: `Camiseta ${n}`, min: 1, max: 1, choices: ["Azul", "Preto"].map((x) => ({ id: `m${n}-${x.toLowerCase()}`, name: x, price: 0 })) },
  ];
  const kit = piece("Kit 2 camisetas", { options: [...each(1), ...each(2)] });
  it("mostra os tamanhos no cartão, uma vez só, e aparece no filtro e na busca", () => {
    expect(sizesText(kit)).toBe("P · M");
    expect(colorsOf(kit)).toEqual(["Azul", "Preto"]);
    expect(ids(filterPieces([kit], "", "M"))).toEqual(["Kit 2 camisetas"]);
    expect(ids(filterPieces([kit], "camiseta azul", null))).toEqual(["Kit 2 camisetas"]);
    expect(ids(filterPieces([kit], "kit m", null))).toEqual(["Kit 2 camisetas"]);
    expect(ids(filterPieces([kit], "", "GG"))).toEqual([]);
  });
  it("combo de produtos diferentes continua como estava", () => {
    const combo = piece("Look", { options: [{ id: "x1-tam", name: "Blusa: Tamanho", unit: "Blusa", min: 1, max: 1, choices: [{ id: "x1-p", name: "P", price: 0 }] }] });
    expect(sizesText(combo)).toBe("");
  });
});
