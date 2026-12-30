/** Os tamanhos que a loja costuma pôr em cada seção. */
import { describe, expect, it } from "vitest";
import { usualFor, usualSizes, type UsualPiece } from "@/lib/piece-agent/usual";
import { axisGroup, presetSizes } from "@/lib/variants";

const preset = (id: string, ...names: string[]) => presetSizes.find((p) => p.id === id)!.sizes.filter((s) => names.includes(s.name));
let day = 0;
/** cada peça é mais nova que a anterior */
const piece = (section: string, choices: { id: string; name: string }[], group: object = {}): UsualPiece => ({
  section,
  options: choices.length ? [{ ...axisGroup("size", choices), ...group }] : [],
  createdAt: new Date(Date.UTC(2026, 0, ++day)),
});
const names = (pieces: UsualPiece[], section: string) => usualFor(usualSizes(pieces), section)?.sizes.map((s) => s.name) ?? null;
const pmg = preset("letras", "P", "M", "G");
const pm = preset("letras", "P", "M");
const jeans = preset("numeros", "38", "40", "42");
const times = <T,>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

describe("tamanhos de costume", () => {
  it("o conjunto mais comum de cada seção, com os ids que a tela marca", () => {
    const list = usualSizes([piece("Vestidos", pmg), piece("Vestidos", pmg), piece("Vestidos", pm), piece("Calças", jeans), piece("Calças", jeans)]);
    expect(usualFor(list, "Vestidos")).toEqual({ section: "Vestidos", sizes: [{ id: "tam_p", name: "P" }, { id: "tam_m", name: "M" }, { id: "tam_g", name: "G" }] });
    expect(usualFor(list, "Calças")?.sizes.map((s) => s.id)).toEqual(["num_38", "num_40", "num_42"]);
  });
  it("acento e maiúscula não separam a seção", () => {
    expect(names([piece("Calças", jeans), piece("CALCAS ", jeans)], "calças")).toEqual(["38", "40", "42"]);
    expect(names([piece("Calças", jeans), piece("Calças", jeans)], "Saias")).toBeNull();
    expect(names([piece("", jeans), piece("", jeans)], "")).toBeNull();
  });
  it("uma peça só não é costume; menos de 40% também não", () => {
    expect(names([piece("Blusas", pmg)], "Blusas")).toBeNull();
    // 2 de 5 = 40%
    expect(names([...times(2, () => piece("Blusas", pmg)), ...times(3, () => piece("Blusas", []))], "Blusas")).toEqual(["P", "M", "G"]);
    expect(names([...times(2, () => piece("Blusas", pmg)), ...times(4, () => piece("Blusas", []))], "Blusas")).toBeNull();
  });
  it("só as 12 últimas contam, em qualquer ordem que venham", () => {
    const old = times(20, () => piece("Blusas", pm));
    const now = times(12, () => piece("Blusas", pmg));
    expect(names([...now, ...old], "Blusas")).toEqual(["P", "M", "G"]);
  });
  it("empate: o que ela usou por último", () => {
    expect(names([piece("Blusas", pmg), piece("Blusas", pmg), piece("Blusas", pm), piece("Blusas", pm)], "Blusas")).toEqual(["P", "M"]);
  });
  it("a ordem em que marcou os tamanhos não importa", () => {
    expect(names([piece("Blusas", pmg), piece("Blusas", [...pmg].reverse())], "Blusas")).toEqual(["P", "M", "G"]);
  });
  it("peça antiga, com o tamanho escrito à mão: vale o tamanho pronto de mesmo nome", () => {
    const old = (...n: string[]) => piece("Blusas", n.map((name, i) => ({ id: `x${i}`, name })), { id: "g1", axis: undefined });
    expect(usualSizes([old("p", "M"), old("P", "m")])).toEqual([{ section: "Blusas", sizes: [{ id: "tam_p", name: "P" }, { id: "tam_m", name: "M" }] }]);
    // 36 e 38 existem em calça e em calçado: não dá para saber
    expect(usualSizes([old("36", "38"), old("36", "38")])).toEqual([]);
    expect(usualSizes([old("37", "38"), old("37", "38")])[0].sizes.map((s) => s.id)).toEqual(["cal_37", "cal_38"]);
    expect(usualSizes([old("Grande"), old("Grande")])).toEqual([]);
  });
  it("tamanho criado pela loja fica de fora, os prontos continuam", () => {
    const more = [...pm, { id: "c1", name: "G4" }];
    expect(names([piece("Blusas", more), piece("Blusas", more)], "Blusas")).toEqual(["P", "M"]);
  });
  it("dado estragado não derruba", () => {
    const bad = (options: unknown): UsualPiece => ({ section: "Blusas", options, createdAt: new Date() });
    expect(usualSizes([bad(null), bad("x"), bad([{ axis: "size" }])])).toEqual([]);
    expect(usualSizes([])).toEqual([]);
  });
});
