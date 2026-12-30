import { describe, expect, it } from "vitest";
import { chargeWire, emptyCharge, readCharge, resolveCharge, turnFlavors, type ChargeForm } from "@/components/painel/charge/form";
import { readWire } from "@/components/painel/charge/wire-schema";
import { absorb, addChoice, adoptPrices, backRow, pricedGone, axisGroups, axisLines, emptyGrid, followPrice, gridError, gridTotal, gridVariants, putBack, readPiece, removeChoice, renameChoice, restoreGrid, setQty, sizeSetFor, takeLinked, type PieceGrid } from "@/components/painel/pieces/grid";
import { parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { cleanVariants, variantAxes, type Variant } from "@/lib/variants";

const group = (over: Partial<OptionGroup>): OptionGroup => ({ id: "g1", name: "Tamanho", min: 1, max: 1, choices: [], ...over });
const c = (id: string, name: string, price = 0) => ({ id, name, price });
const SIZES = group({ id: "eixo_tam", axis: "size", choices: [c("tam_p", "P"), c("tam_m", "M")] });
const COLORS = group({ id: "eixo_cor", name: "Cor", axis: "color", choices: [c("az", "Azul"), c("pt", "Preto")] });
const GIFT = group({ id: "emb", name: "Embrulho", min: 0, choices: [c("sim", "Para presente", 500)] });
const open = (options: OptionGroup[], variants: Variant[] = [], over = {}) => readPiece({ price: 5000, priceType: "FIXED", options, ...over }, variants, "fashion");
const fixed = emptyCharge("fashion", "fixed");
const size = (g: PieceGrid, id: string, name: string, form: ChargeForm = fixed) => addChoice(g, axisLines(g, form), "size", { id, name });
const color = (g: PieceGrid, id: string, name: string) => addChoice(g, axisLines(g, fixed), "color", { id, name });

describe("o tamanho com preço chega ao servidor como tamanho", () => {
  it("o eixo passa pela leitura do que veio da tela", () => {
    const form: ChargeForm = { ...fixed, title: "Tamanho", flavorAxis: "size", fixed: { price: "", on: true, rows: [{ id: "tam_p", name: "P", price: "50,00" }, { id: "tam_g", name: "G", price: "60,00" }] } };
    const wire = readWire(JSON.stringify(chargeWire(form, "fashion")));
    expect(wire?.flavorAxis).toBe("size");
    const r = resolveCharge(wire!, []);
    expect(r.ok && variantAxes(r.options).size?.choices.map((x) => x.id)).toEqual(["tam_p", "tam_g"]);
  });
  it("eixo desconhecido não passa", () => {
    expect(readWire(JSON.stringify({ ...chargeWire(fixed, "fashion"), flavorAxis: "peso" }))).toBeNull();
  });
});

describe("tamanhos e quantidade", () => {
  it("peça nova: tocar no tamanho já põe uma unidade", () => {
    const g = size(size(emptyGrid(), "tam_p", "P"), "tam_m", "M");
    expect(gridVariants(g, axisLines(g, fixed))).toEqual([{ s: "tam_p", c: "", q: 1 }, { s: "tam_m", c: "", q: 1 }]);
    expect(gridTotal(g, axisLines(g, fixed))).toBe(2);
  });
  it("tamanho que já está na lista não entra duas vezes, nem com outro id", () => {
    const g = size(emptyGrid(), "tam_p", "P");
    expect(size(g, "xyz", " p ")).toBe(g);
  });
  it("mudar o nome mantém a quantidade", () => {
    const g = renameChoice(setQty(size(emptyGrid(), "tam_p", "P"), "tam_p", "", 4), "size", "tam_p", "Pequeno");
    expect(gridVariants(g, axisLines(g, fixed))).toEqual([{ s: "tam_p", c: "", q: 4 }]);
    expect(axisGroups(g, fixed)[0].choices[0].name).toBe("Pequeno");
  });
  it("quantidade fica entre 0 e 999", () => {
    const g = size(emptyGrid(), "tam_p", "P");
    expect(gridTotal(setQty(g, "tam_p", "", -3), axisLines(g, fixed))).toBe(0);
    expect(gridTotal(setQty(g, "tam_p", "", 5000), axisLines(g, fixed))).toBe(999);
  });
  it("tirar um tamanho e desfazer: volta no mesmo lugar, com a quantidade, e o que mudou depois fica", () => {
    const full = setQty(size(size(size(emptyGrid(), "tam_p", "P"), "tam_m", "M"), "tam_g", "G"), "tam_m", "", 3);
    const out = setQty(removeChoice(full, "size", "tam_m"), "tam_p", "", 7);
    expect(gridVariants(out, axisLines(out, fixed))!.map((v) => v.s)).toEqual(["tam_p", "tam_g"]);
    const back = putBack(out, full, "size", "tam_m");
    expect(gridVariants(back, axisLines(back, fixed))).toEqual([{ s: "tam_p", c: "", q: 7 }, { s: "tam_m", c: "", q: 3 }, { s: "tam_g", c: "", q: 1 }]);
  });
  it("sem nenhum tamanho a peça volta a ter uma quantidade só", () => {
    const g = removeChoice(size(emptyGrid(), "tam_p", "P"), "size", "tam_p");
    expect(gridVariants(g, axisLines(g, fixed))).toBeNull();
    expect(axisGroups(g, fixed)).toEqual([]);
  });
  it("nome vazio ou repetido não salva", () => {
    const g = size(size(emptyGrid(), "tam_p", "P"), "tam_m", "M");
    expect(gridError(axisLines(g, fixed))).toBeNull();
    expect(gridError(axisLines(renameChoice(g, "size", "tam_m", "p"), fixed))).toMatch(/repetido/);
    expect(gridError(axisLines(renameChoice(g, "size", "tam_m", " "), fixed))).toMatch(/nome/);
  });
});

describe("cores", () => {
  const two = size(setQty(size(emptyGrid(), "tam_p", "P"), "tam_p", "", 3), "tam_m", "M");
  it("a primeira cor fica com o que já estava contado; a segunda começa em zero", () => {
    const g = color(color(two, "az", "Azul"), "pt", "Preto");
    expect(gridVariants(g, axisLines(g, fixed))).toEqual([
      { s: "tam_p", c: "az", q: 3 }, { s: "tam_p", c: "pt", q: 0 }, { s: "tam_m", c: "az", q: 1 }, { s: "tam_m", c: "pt", q: 0 },
    ]);
  });
  it("tirar a última cor não perde a quantidade", () => {
    const g = removeChoice(color(two, "az", "Azul"), "color", "az");
    expect(gridTotal(g, axisLines(g, fixed))).toBe(4);
  });
  it("peça só com cor, e o primeiro tamanho depois", () => {
    const only = setQty(color(emptyGrid(), "az", "Azul"), "", "az", 6);
    expect(gridVariants(only, axisLines(only, fixed))).toEqual([{ s: "", c: "az", q: 6 }]);
    const g = size(only, "tam_p", "P");
    expect(gridVariants(g, axisLines(g, fixed))).toEqual([{ s: "tam_p", c: "az", q: 6 }]);
  });
});

describe("abrir uma peça salva", () => {
  it("com quantidade: abre a grade, e os outros grupos seguem no editor", () => {
    const p = open([SIZES, COLORS, GIFT], [{ s: "tam_p", c: "az", q: 2 }, { s: "tam_p", c: "pt", q: 0 }, { s: "tam_m", c: "az", q: 0 }, { s: "tam_m", c: "pt", q: 1 }]);
    expect(p.rest).toEqual([GIFT]);
    expect(p.grid.counted).toBe(true);
    expect(gridTotal(p.grid, axisLines(p.grid, p.form))).toBe(3);
    // salvar sem mexer manda as mesmas opções
    expect(axisGroups(p.grid, p.form).map(({ choices, ...g }) => ({ ...g, choices: choices.map(({ id, name, price }) => ({ id, name, price })) }))).toEqual([SIZES, COLORS]);
  });
  it("peça antiga, sem quantidade: nada é contado até a loja dizer, e nada se perde", () => {
    const old = [group({ id: "velho", choices: [c("a1", "P"), { ...c("a2", "M"), off: true }] }), group({ id: "cor", name: "Cor", choices: [c("b1", "Azul")] })];
    const p = open(old);
    expect(p.grid.counted).toBe(false);
    expect(gridVariants(p.grid, axisLines(p.grid, p.form))).toBeNull();
    const [s, k] = axisGroups(p.grid, p.form);
    expect(s).toMatchObject({ id: "velho", name: "Tamanho", axis: "size" });
    expect(s.choices[1].off).toBe(true);
    expect(k).toMatchObject({ id: "cor", axis: "color" });
    // a primeira quantidade liga a conta: o resto é zero, e quem diz se acabou passa a ser o número
    const g = setQty(p.grid, "a1", "b1", 2);
    expect(gridVariants(g, axisLines(g, p.form))).toEqual([{ s: "a1", c: "b1", q: 2 }, { s: "a2", c: "b1", q: 0 }]);
    expect(axisGroups(g, p.form)[0].choices.map((x) => x.off)).toEqual([false, false]);
  });
  it("tamanho que custa mais caro abre como preço por tamanho, com o mesmo valor", () => {
    const p = open([group({ id: "eixo_tam", axis: "size", choices: [c("tam_p", "P"), c("tam_g", "G", 1000)] })], [{ s: "tam_p", c: "", q: 1 }, { s: "tam_g", c: "", q: 2 }]);
    expect(p.form.fixed.on).toBe(true);
    expect(p.form.flavorAxis).toBe("size");
    expect(p.form.fixed.rows.map((r) => [r.id, r.price])).toEqual([["tam_p", "50,00"], ["tam_g", "60,00"]]);
    expect(gridTotal(p.grid, axisLines(p.grid, p.form))).toBe(3);
    expect(axisGroups(p.grid, p.form)).toEqual([]);
  });
  it("grupo ligado aos adicionais da loja fica no editor; trazer para cá solta a ligação", () => {
    const linked = group({ id: "loja1", lib: "loja1", choices: [c("x1", "P"), c("x2", "M")] });
    const p = open([linked]);
    expect(p.rest).toEqual([linked]);
    const t = takeLinked(p.grid, [{ id: "loja1", lib: "loja1" }, GIFT], [{ id: "loja1", name: "Tamanho", min: 1, max: 1, choices: [c("x1", "P"), c("x2", "M")] }], p.form)!;
    expect(t.options).toEqual([GIFT]);
    expect(axisGroups(t.grid, p.form)[0]).toMatchObject({ axis: "size" });
    expect(axisLines(t.grid, p.form).sizes.map((x) => x.id)).toEqual(["x1", "x2"]);
    expect(t.grid.counted).toBe(false);
  });
});

describe("o preço muda pelo tamanho", () => {
  const base: ChargeForm = { ...fixed, fixed: { ...fixed.fixed, price: "50,00" } };
  const g = setQty(size(size(emptyGrid(), "tam_p", "P"), "tam_m", "M"), "tam_m", "", 4);
  it("ligar leva os tamanhos para a lista de preços, com o preço que já estava; desligar traz de volta", () => {
    const on = followPrice(base, turnFlavors(base, true), g);
    expect(on.form).toMatchObject({ flavorAxis: "size", fixed: { on: true, rows: [{ id: "tam_p", name: "P", price: "50,00" }, { id: "tam_m", name: "M", price: "50,00" }] } });
    expect(gridTotal(on.grid, axisLines(on.grid, on.form))).toBe(5);
    expect(axisGroups(on.grid, on.form)).toEqual([]);
    const changed: ChargeForm = { ...on.form, fixed: { ...on.form.fixed, rows: [...on.form.fixed.rows, { id: "novo", name: "XG", price: "70,00" }] } };
    const off = followPrice(changed, turnFlavors(changed, false), on.grid);
    expect(off.form.flavorAxis).toBeUndefined();
    expect(axisGroups(off.grid, off.form)[0].choices.map((x) => [x.id, x.name, x.price])).toEqual([["tam_p", "P", 0], ["tam_m", "M", 0], ["novo", "XG", 0]]);
    expect(gridTotal(off.grid, axisLines(off.grid, off.form))).toBe(5);
    // ligar outra vez lembra os preços
    const again = followPrice(off.form, turnFlavors(off.form, true), off.grid);
    expect(again.form.fixed.rows.map((r) => r.price)).toEqual(["50,00", "50,00", "70,00"]);
  });
  it("preço que muda por outra coisa (modelo) não vira tamanho", () => {
    const p = readCharge({ price: 5000, priceType: "FIXED", options: parseOptionGroups([{ ...group({ id: "mod", name: "Modelo", choices: [c("m1", "Liso"), c("m2", "Bordado", 1000)] }), role: "flavor" }]) }, "fashion");
    const off = followPrice(p.form, turnFlavors(p.form, false), g);
    expect(off.grid).toBe(g);
    const on = followPrice(off.form, turnFlavors(off.form, true), g);
    expect(on.form.flavorAxis).toBeUndefined();
    expect(on.form.fixed.rows.map((r) => r.name)).toEqual(["Liso", "Bordado"]);
  });
});

describe("rascunho, conferente e tamanhos prontos", () => {
  it("rascunho antigo: o que um pedido baixou depois não volta; o que a loja digitou fica", () => {
    const from: Variant[] = [{ s: "tam_p", c: "", q: 2 }, { s: "tam_m", c: "", q: 1 }];
    const g = setQty(open([SIZES], from).grid, "tam_m", "", 9);
    const back = restoreGrid(g, from, [{ s: "tam_p", c: "", q: 1 }, { s: "tam_m", c: "", q: 0 }]);
    expect(gridVariants(back, axisLines(back, fixed))).toEqual([{ s: "tam_p", c: "", q: 1 }, { s: "tam_m", c: "", q: 9 }]);
  });
  it("grupo Tamanho que o conserto criou vai para a grade", () => {
    const r = absorb(emptyGrid(), [group({ id: "n1", choices: [c("k1", "P"), c("k2", "M")] }), GIFT], fixed);
    expect(r.options).toEqual([GIFT]);
    expect(axisLines(r.grid, fixed).sizes.map((x) => x.name)).toEqual(["P", "M"]);
    // já tem tamanho: não troca
    const mine = size(emptyGrid(), "tam_p", "P");
    expect(absorb(mine, [group({ id: "n1", choices: [c("k1", "P")] })], fixed).grid).toBe(mine);
  });
  it("conserto que põe preço em cada tamanho mantém os ids da peça", () => {
    const g = setQty(size(size(emptyGrid(), "tam_p", "P"), "tam_m", "M"), "tam_m", "", 4);
    const f = adoptPrices({ ...fixed, title: "Tamanho", fixed: { price: "", on: true, rows: [{ id: "ck_f1", name: "p", price: "10,00" }, { id: "ck_f2", name: "M", price: "12,00" }, { id: "ck_f3", name: "G", price: "15,00" }] } }, g);
    expect(f.fixed.rows.map((r) => r.id)).toEqual(["tam_p", "tam_m", "ck_f3"]);
    expect(gridTotal(g, axisLines(g, f))).toBe(5);
    expect(adoptPrices({ ...f, flavorAxis: undefined, title: "Modelo" }, g).flavorAxis).toBeUndefined();
  });
  it("tirar da lista de preços um tamanho com peças avisa, e o Desfazer devolve no mesmo lugar", () => {
    const g = setQty(setQty(emptyGrid(), "p", "", 2), "m", "", 0);
    const on: ChargeForm = { ...fixed, title: "Tamanho", flavorAxis: "size", fixed: { price: "", on: true, rows: [{ id: "p", name: "P", price: "10,00" }, { id: "m", name: "M", price: "12,00" }] } };
    const without = (id: string): ChargeForm => ({ ...on, fixed: { ...on.fixed, rows: on.fixed.rows.filter((r) => r.id !== id) } });
    const gone = pricedGone(on, without("p"), g)!;
    expect(gone).toMatchObject({ units: 2, at: 0, row: { name: "P" } });
    expect(backRow(without("p"), gone).fixed.rows.map((r) => r.id)).toEqual(["p", "m"]);
    expect(backRow(on, gone)).toBe(on);
    expect(pricedGone(on, without("m"), g)).toBeNull();
    expect(pricedGone(on, on, g)).toBeNull();
  });
  it("sugere a lista de tamanhos que combina com o que já está na peça", () => {
    expect(sizeSetFor([], "moda").id).toBe("letras");
    expect(sizeSetFor([], "calcados").id).toBe("calcado");
    expect(sizeSetFor([c("a", "38"), c("b", "40")], "moda").id).toBe("numeros");
    expect(sizeSetFor([c("a", "Único demais")], "moda").id).toBe("letras");
  });
  it("o que a tela manda é uma grade que o servidor aceita igual", () => {
    const g = color(size(size(emptyGrid(), "tam_p", "P"), "tam_m", "M"), "az", "Azul");
    const sent = gridVariants(g, axisLines(g, fixed))!;
    expect(cleanVariants(sent, axisGroups(g, fixed))).toEqual(sent);
  });
});
