import { describe, expect, it } from "vitest";
import { groupIssue, type PhotoGroup } from "@/lib/product-photo/groups";
import { choiceToRow, dropGroup, groupToRows, rowsToGroup, setGroupItems } from "@/lib/product-photo/moves";
import type { PhotoList, PhotoRow } from "@/lib/product-photo/rows";

const row = (key: string, name: string, section: string, over: Partial<PhotoRow> = {}): PhotoRow => ({ key, name, price: "4,00", priceType: "FIXED", description: "", section, unsure: false, ...over });
const group = (key: string, name: string, n = 2): PhotoGroup => ({ key, name, min: 0, max: 20, unsure: false, choices: Array.from({ length: n }, (_, i) => ({ name: `Molho ${i + 1}`, price: "2,00" })) });
const list = (): PhotoList => ({ items: [row("r0", "X-Tudo", "Lanches", { groups: ["g0"] }), row("r1", "Adicional de bacon", "Adicionais"), row("r2", "Suco de uva", "Bebidas")], groups: [group("g0", "Molhos")] });

describe("item vira adicional", () => {
  it("cria o grupo, liga no que não é bebida e não muda a lista de antes", () => {
    const l = list();
    const r = rowsToGroup(l, ["r1"], {});
    expect(r.items.map((x) => [x.name, x.groups])).toEqual([["X-Tudo", ["g0", "n0"]], ["Suco de uva", undefined]]);
    expect(r.groups[1]).toMatchObject({ key: "n0", name: "Adicionais", min: 0, max: 20, choices: [{ name: "Bacon", price: "4,00" }] });
    expect(l).toEqual(list());
  });
  it("entra num grupo que já existe; o que passa de 20 continua em outro", () => {
    expect(rowsToGroup(list(), ["r1"], { group: "g0" }).groups).toMatchObject([{ key: "g0", choices: [{}, {}, { name: "Bacon" }] }]);
    const r = rowsToGroup({ ...list(), groups: [group("g0", "Molhos", 20)] }, ["r1"], { group: "g0" });
    expect(r.groups.map((g) => [g.name, g.choices.length])).toEqual([["Molhos", 20], ["Molhos 2", 1]]);
    expect(r.items[0].groups).toEqual(["g0", "n0"]);
  });
  it("item com dois preços lidos leva os dois: a tela pede para escolher", () => {
    const l = list();
    l.items[1].alt = "5,00";
    const [, g] = rowsToGroup(l, ["r1"], {}).groups;
    expect(g.choices).toEqual([{ name: "Bacon", price: "4,00" }, { name: "Bacon", price: "5,00" }]);
    expect(groupIssue(g)).toBe("“Bacon” está repetido");
  });
  it("item por kg, sob consulta, com grupo próprio ou que não existe mais fica como está", () => {
    const l = list();
    l.items[1].measure = { unit: "kg" };
    for (const keys of [["r1"], ["r0"], ["sumiu"]]) expect(rowsToGroup(l, keys, {})).toEqual(l);
    expect(rowsToGroup(list(), ["r1"], { group: "sumiu" })).toEqual(list());
  });
});

describe("adicional vira item", () => {
  it("uma escolha sai do grupo e entra no fim da seção; grupo vazio some", () => {
    const one = choiceToRow(list(), "g0", 0, "Lanches");
    expect(one.items.map((r) => r.name)).toEqual(["X-Tudo", "Molho 1", "Adicional de bacon", "Suco de uva"]);
    expect(one.groups[0].choices).toEqual([{ name: "Molho 2", price: "2,00" }]);
    const all = groupToRows(list(), "g0");
    expect(all.items.map((r) => [r.name, r.section, r.groups])).toEqual([["X-Tudo", "Lanches", undefined], ["Adicional de bacon", "Adicionais", undefined], ["Suco de uva", "Bebidas", undefined], ["Molho 1", "Molhos", undefined], ["Molho 2", "Molhos", undefined]]);
    expect(all.groups).toEqual([]);
    expect(new Set(all.items.map((r) => r.key)).size).toBe(5);
    expect(choiceToRow(list(), "g0", 9)).toEqual(list());
  });
});

it("trocar os itens do grupo e tirar o grupo", () => {
  expect(setGroupItems(list(), "g0", ["r2"]).items.map((r) => r.groups)).toEqual([undefined, undefined, ["g0"]]);
  expect(dropGroup(list(), "g0")).toMatchObject({ groups: [], items: [{ key: "r0" }, { key: "r1" }, { key: "r2" }] });
  expect(dropGroup(list(), "g0").items[0].groups).toBeUndefined();
});

describe("onde o adicional novo vale", () => {
  it("nem bebida, nem sobremesa, nem outro adicional", () => {
    const l = list();
    l.items.push(row("r3", "Pudim", "Sobremesas"), row("r4", "Adicional de ovo", "Adicionais"));
    expect(rowsToGroup(l, ["r1"], {}).items.filter((r) => r.groups?.includes("n0")).map((r) => r.name)).toEqual(["X-Tudo"]);
  });
});
