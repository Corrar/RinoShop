/** Quantidade por tamanho e cor: regras puras (lib/variants.ts) e o eixo no grupo de opções. */
import { describe, expect, it } from "vitest";
import { serialize, toDraft } from "@/components/painel/addon-draft";
import { whyNoBuild } from "@/components/painel/charge/build";
import { chargeWire, readCharge, resolveCharge } from "@/components/painel/charge/form";
import { buildOf, pricedOptions } from "@/lib/build";
import { parseOptionGroups, resolveOptions, type OptionGroup } from "@/lib/cart";
import {
  availableColors, availableSizes, axisGroup, canUseVariants, cleanVariants, hasVariants, isFashion, presetSizes, qtyOf, sizeSummary, totalOf, variantAxes, variantKeyOf, variantText, isAxisLike, withAxes,
  type Variant,
} from "@/lib/variants";

const size: OptionGroup = { id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: [{ id: "p", name: "P", price: 0 }, { id: "m", name: "M", price: 0 }, { id: "g", name: "G", price: 0 }] };
const color: OptionGroup = { id: "cor", name: "Cor", min: 1, max: 1, axis: "color", choices: [{ id: "az", name: "Azul", price: 0 }, { id: "pr", name: "Preto", price: 0 }] };
const extra: OptionGroup = { id: "emb", name: "Embrulho", min: 0, max: 1, choices: [{ id: "sim", name: "Para presente", price: 500 }] };
const both = [size, color, extra];
const grid: Variant[] = [{ s: "p", c: "az", q: 1 }, { s: "m", c: "az", q: 0 }, { s: "m", c: "pr", q: 2 }, { s: "g", c: "pr", q: 0 }];

describe("eixo no grupo de opções", () => {
  it("é lido, preservado e força escolha de 1", () => {
    const [g] = parseOptionGroups([{ ...size, min: 0, max: 3 }]);
    expect(g).toMatchObject({ axis: "size", min: 1, max: 1 });
    expect(parseOptionGroups(parseOptionGroups(both))).toEqual(parseOptionGroups(both));
  });
  it("vale no tamanho com preço próprio e a conta sai certa", () => {
    const [g] = parseOptionGroups([{ ...size, role: "flavor", choices: [{ id: "p", name: "P", price: 0 }, { id: "gg", name: "GG", price: 1000 }] }]);
    expect(g).toMatchObject({ axis: "size", role: "flavor" });
    expect(resolveOptions([g], ["gg"])).toMatchObject({ ok: true, extra: 1000 });
    expect(variantKeyOf([g], ["gg"])).toEqual({ s: "gg", c: "" });
  });
  it("eixo inventado, repetido, em pacote ou em grupo da loja não vale", () => {
    expect(parseOptionGroups([{ ...size, axis: "peso" }])[0].axis).toBeUndefined();
    expect(parseOptionGroups([size, { ...color, axis: "size" }]).map((g) => g.axis)).toEqual(["size", undefined]);
    expect(parseOptionGroups([{ ...size, role: "pack" }])[0].axis).toBeUndefined();
    expect(parseOptionGroups([{ ...size, lib: "abc" }])[0].axis).toBeUndefined();
  });
  it("item sem eixo continua igual", () => {
    expect(parseOptionGroups([extra])).toEqual([extra]);
    expect(Object.keys(parseOptionGroups([extra])[0])).not.toContain("axis");
  });
  it("sobrevive ao formulário do item, com e sem preço por tamanho", () => {
    expect(serialize(toDraft([size]))[0].axis).toBe("size");
    const priced: OptionGroup = { ...size, role: "flavor", choices: [{ id: "p", name: "P", price: 0 }, { id: "gg", name: "GG", price: 1000 }] };
    const { form, rest } = readCharge({ price: 5000, priceType: "FIXED", measure: null, options: [priced, color] } as never, "fashion");
    const back = resolveCharge(chargeWire(form, "fashion"), rest);
    expect(back.ok && back.options.map((g) => [g.id, g.axis, g.role])).toEqual([["tam", "size", "flavor"], ["cor", "color", undefined]]);
  });
});

describe("variações", () => {
  it("acha os eixos e a variação pelas escolhas", () => {
    expect(variantAxes(both)).toMatchObject({ size: { id: "tam" }, color: { id: "cor" } });
    expect(variantAxes([extra])).toEqual({ size: null, color: null });
    expect(variantKeyOf(both, ["m", "pr", "sim"])).toEqual({ s: "m", c: "pr" });
    expect(variantKeyOf([size], ["m"])).toEqual({ s: "m", c: "" });
    expect(variantKeyOf(both, ["m"])).toBeNull();
    expect(variantKeyOf(both, ["m", "p", "pr"])).toBeNull();
    expect(variantKeyOf([extra], ["sim"])).toBeNull();
  });
  it("sacola antiga: o id antigo da escolha ainda acha a variação", () => {
    expect(variantKeyOf([{ ...size, choices: [{ id: "p2", name: "P", price: 0, was: "p" }] }], ["p"])).toEqual({ s: "p2", c: "" });
  });
  it("quantidade, soma e o que ainda tem", () => {
    expect(qtyOf(grid, { s: "m", c: "pr" })).toBe(2);
    expect(qtyOf(grid, { s: "g", c: "az" })).toBe(0);
    expect(totalOf(grid)).toBe(3);
    expect([hasVariants(grid), hasVariants([]), hasVariants(undefined)]).toEqual([true, false, false]);
    expect(availableSizes(both, grid)).toEqual(["p", "m"]);
    expect(availableSizes(both, grid, "az")).toEqual(["p"]);
    expect(availableColors(both, grid)).toEqual(["az", "pr"]);
    expect(availableColors(both, grid, "m")).toEqual(["pr"]);
    expect(availableSizes([{ ...size, choices: size.choices.map((c) => (c.id === "p" ? { ...c, off: true as const } : c)) }], [{ s: "p", c: "", q: 1 }])).toEqual([]);
  });
  it("resumo na ordem dos tamanhos, somando as cores", () => {
    expect(sizeSummary(both, [...grid, { s: "p", c: "pr", q: 1 }])).toEqual([{ name: "P", qty: 2 }, { name: "M", qty: 2 }]);
    expect(sizeSummary([color], [{ s: "", c: "pr", q: 4 }])).toEqual([{ name: "Preto", qty: 4 }]);
    expect(variantText(both, { s: "m", c: "az" })).toBe("M, Azul");
    expect(variantText([size], { s: "m", c: "" })).toBe("M");
  });
  it("limpa a grade: todas as combinações, sem id inventado, de 0 a 999, sem repetição", () => {
    const out = cleanVariants([{ s: "p", c: "az", q: "3" }, { s: "p", c: "az", q: 5 }, { s: "m", c: "pr", q: 5000 }, { s: "g", c: "az", q: -2 }, { s: "x", c: "az", q: 1 }, { s: "g", c: "pr", q: 1.5 }, { s: "p", c: "", q: 9 }, null, 7], both);
    expect(out).toHaveLength(6);
    expect(out.filter((v) => v.q)).toEqual([{ s: "p", c: "az", q: 5 }, { s: "m", c: "pr", q: 999 }]);
    expect(cleanVariants("lixo", [size])).toEqual([{ s: "p", c: "", q: 0 }, { s: "m", c: "", q: 0 }, { s: "g", c: "", q: 0 }]);
    expect(cleanVariants([{ s: "p", c: "", q: 1 }], [extra])).toEqual([]);
  });
});

describe("quem pode usar", () => {
  const loja = { categorySlug: "moda" };
  it("só moda e calçados que não prestam serviço", () => {
    expect([isFashion(loja), isFashion({ category: { slug: "calcados" } }), isFashion({ categorySlug: "lanches" }), isFashion({ categorySlug: "moda", offersServices: true })]).toEqual([true, true, false, false]);
  });
  it("não vale com medida, pacote, orçamento, curso, combo nem sob encomenda", () => {
    const ok = { options: [size] };
    expect(canUseVariants(loja, ok)).toBe(true);
    expect(canUseVariants({ categorySlug: "lanches" }, ok)).toBe(false);
    for (const p of [
      { measure: { unit: "m", min: 1000, step: 100, weigh: false } }, { options: [{ ...size, role: "pack" }] }, { priceType: "QUOTE" }, { course: { format: "CLASS" } },
      { comboItems: [{ productId: "a", qty: 1 }] }, { leadTimeDays: 5 },
    ])
      expect(canUseVariants(loja, { ...ok, ...p }), JSON.stringify(p)).toBe(false);
  });
  it("tamanhos prontos têm ids estáveis e cabem num grupo", () => {
    expect(presetSizes.map((p) => p.name)).toEqual(["PP P M G GG XG", "34 a 48", "Calçado 33 a 44", "Infantil 2 a 16", "Único"]);
    expect(presetSizes[0].sizes[1]).toMatchObject({ id: "tam_p", name: "P" });
    for (const p of presetSizes) expect(parseOptionGroups([axisGroup("size", p.sizes)])[0]).toMatchObject({ axis: "size", choices: p.sizes });
    const ids = presetSizes.flatMap((p) => p.sizes.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("peça antiga: reconhece Tamanho e Cor pelo nome, sem mexer em adicional nem em grupo da loja", () => {
    const old = [{ ...size, axis: undefined, name: "Numeração" }, { ...color, axis: undefined, name: "Cores" }, { ...extra, name: "Cor do laço" }];
    expect(withAxes(old).map((g) => g.axis)).toEqual(["size", "color", undefined]);
    expect(withAxes([{ ...size, axis: undefined, min: 0 }])[0].axis).toBeUndefined();
    expect(withAxes([{ ...size, axis: undefined, lib: "l1" }])[0].axis).toBeUndefined();
    expect(isAxisLike({ name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 0 }] })).toBe(true);
    expect(isAxisLike({ name: "Para presente", min: 0, max: 1, choices: [{ id: "e", name: "Embrulho", price: 500 }] })).toBe(false);
  });
});

describe("peça em que o cliente monta cada um", () => {
  const store = { categorySlug: "moda" };
  const size = { id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 0 }, { id: "m", name: "M", price: 0 }] };
  const extra = { ...size, id: "e", name: "Estampa" };
  const build = { units: 2, name: "Camiseta" };

  it("não conta por tamanho: seria uma escolha por unidade do kit", () => {
    expect(canUseVariants(store, { options: [size] })).toBe(true);
    expect(canUseVariants(store, { options: [size], build })).toBe(false);
  });
  it("sem tamanho nem cor, o kit segue com o estoque dele", () => expect(canUseVariants(store, { options: [extra], build })).toBe(true));
  it("com tamanho contado, o cliente não monta cada um", () => {
    const item = { name: "Kit 2 camisetas", options: [axisGroup("size", size.choices)], priceType: "FIXED", build };
    expect(buildOf(item, "fashion")).toBeNull();
    expect(buildOf({ ...item, options: [size] }, "fashion")).toEqual(build);
    expect(whyNoBuild(item, "fashion")).toMatch(/uma peça por vez/);
    expect(pricedOptions(item, item.options)).toBe(item.options);
  });
});
