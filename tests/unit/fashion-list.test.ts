/** A lista de peças da loja de roupa: novidades, ordem, tamanhos para filtrar e vendidas (lib/fashion-list.ts). */
import { describe, expect, it } from "vitest";
import { filterBySize, isNew, keepAuto, newestFirst, novelties, shopGroups, sizesInStock, sold } from "@/lib/fashion-list";

const NOW = new Date("2026-12-29T15:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const piece = (id: string, days: number, over: object = {}) => ({ id, section: "Vestidos", sortOrder: 0, createdAt: ago(days), available: true, stock: null as number | null, options: [] as unknown, ...over });
const sizes = (...names: string[]) => [{ id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: names.map((name) => ({ id: name.toLowerCase(), name, price: 0 })) }];
const ids = (list: { id: string }[]) => list.map((p) => p.id);

describe("novidades", () => {
  it("vale por 14 dias, também com a data em texto", () => {
    expect([isNew(piece("a", 13.9), NOW), isNew(piece("b", 14.1), NOW), isNew({ createdAt: ago(1).toISOString() }, NOW)]).toEqual([true, false, true]);
  });
  it("mais nova primeiro, até 12, sem as vendidas", () => {
    const list = [piece("velha", 40), piece("vendida", 0, { stock: 0, available: false }), ...Array.from({ length: 15 }, (_, i) => piece(`n${i}`, 13 - i * 0.5))];
    const out = novelties(list, NOW);
    expect(out).toHaveLength(12);
    expect(out[0].id).toBe("n14");
    expect(ids(out)).not.toContain("vendida");
  });
  it("loja só com peça nova não repete tudo no topo; a vendida não conta como outra peça", () => {
    expect(novelties([piece("a", 1), piece("b", 2)], NOW)).toEqual([]);
    expect(novelties([piece("a", 1), piece("velha", 30, { available: false })], NOW)).toEqual([]);
    expect(novelties([piece("velha", 30)], NOW)).toEqual([]);
  });
});

describe("ordem dentro da seção", () => {
  it("sem organizar: a mais nova vem primeiro e as seções ficam no lugar", () => {
    const list = [piece("v1", 9, { sortOrder: 0 }), piece("s1", 8, { sortOrder: 1, section: "Saias" }), piece("v2", 3, { sortOrder: 2 }), piece("s2", 1, { sortOrder: 3, section: "Saias" })];
    expect(ids(newestFirst(list))).toEqual(["v2", "v1", "s2", "s1"]);
  });
  it("organizada à mão: fica como a loja deixou, só naquela seção", () => {
    const list = [piece("v2", 3, { sortOrder: 0 }), piece("v1", 9, { sortOrder: 1 }), piece("v3", 1, { sortOrder: 2 }), piece("s1", 8, { sortOrder: 3, section: "Saias" }), piece("s2", 1, { sortOrder: 4, section: "Saias" })];
    expect(ids(newestFirst(list))).toEqual(["v2", "v1", "v3", "s2", "s1"]);
  });
  it("cadastradas juntas ficam na ordem em que vieram", () => {
    expect(ids(newestFirst([piece("a", 2, { sortOrder: 0 }), piece("b", 2, { sortOrder: 1 }), piece("c", 1, { sortOrder: 2 })]))).toEqual(["c", "a", "b"]);
  });
  const abc = () => [piece("a", 9, { sortOrder: 0 }), piece("b", 5, { sortOrder: 1 }), piece("c", 1, { sortOrder: 2 })];
  it("Organizar abre na ordem que a loja mostra", () => {
    expect(shopGroups(abc()).map((g) => [g.section, ids(g.items)])).toEqual([["Vestidos", ["c", "b", "a"]]]);
  });
  // o que "Organizar" grava, e o que a loja mostra depois
  const save = (list: ReturnType<typeof abc>, wanted: string[]) => {
    const order = keepAuto(wanted.map((id) => list.find((p) => p.id === id)!));
    return list.map((p) => ({ ...p, sortOrder: order.indexOf(p.id) }));
  };
  it("salvar sem mexer na seção não a prende: a próxima novidade ainda entra na frente", () => {
    const saved = save(abc(), ["c", "b", "a"]);
    expect(ids(newestFirst(saved))).toEqual(["c", "b", "a"]);
    expect(ids(newestFirst([...saved, piece("d", 0, { sortOrder: 3 })]))).toEqual(["d", "c", "b", "a"]);
  });
  it("subir uma peça muda só ela", () => {
    expect(ids(newestFirst(save(abc(), ["b", "c", "a"])))).toEqual(["b", "c", "a"]);
  });
});

describe("tamanhos", () => {
  const list = [
    piece("a", 1, { options: sizes("P", "M"), variants: [{ s: "p", c: "", q: 1 }, { s: "m", c: "", q: 0 }], stock: 1 }),
    piece("b", 1, { options: sizes("GG", "G", "42", "38"), variants: [{ s: "gg", c: "", q: 2 }, { s: "g", c: "", q: 0 }, { s: "42", c: "", q: 1 }, { s: "38", c: "", q: 1 }], stock: 4 }),
    // peça antiga: tem tamanhos e ainda não tem quantidade em cada um
    piece("antiga", 1, { options: [{ ...sizes("p", "XG")[0], axis: undefined }] }),
    piece("acabou", 1, { options: sizes("PP"), variants: [{ s: "pp", c: "", q: 0 }], stock: 0, available: false }),
    piece("lisa", 1),
  ];
  it("só os que têm unidade, na ordem de quem veste, sem repetir", () => {
    expect(sizesInStock(list)).toEqual(["P", "GG", "XG", "38", "42"]);
  });
  it("filtra pelo nome do tamanho", () => {
    expect(ids(filterBySize(list, "P"))).toEqual(["a", "antiga"]);
    expect(ids(filterBySize(list, "M"))).toEqual([]);
    expect(filterBySize(list, null)).toHaveLength(5);
  });
});

it("vendida: sem estoque ou fora de venda", () => {
  expect([sold({ available: true, stock: null }), sold({ available: true, stock: 2 }), sold({ available: true, stock: 0 }), sold({ available: false, stock: null })]).toEqual([false, false, true, true]);
});
