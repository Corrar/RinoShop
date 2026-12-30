import { describe, expect, it } from "vitest";
import type { Reading } from "@/lib/nutrition/calc";
import { bmiChange, bmiText, cm, delta, kg, num, pct, readDecimal, readingText } from "@/lib/nutrition/format";

describe("números na tela", () => {
  it("vírgula e casas", () => {
    expect([num(22.857, 1), num(0.5371, 2), num(1234.5, 1)]).toEqual(["22,9", "0,54", "1.234,5"]);
    expect([kg(72), kg(72.44), cm(165), cm(80.5), pct(25.3)]).toEqual(["72,0 kg", "72,4 kg", "165 cm", "80,5 cm", "25,3%"]);
  });
  it("diferença bate com os números que aparecem", () => {
    expect(delta(72.44, 73.96, "kg")).toBe("-1,6 kg");
    expect(delta(74, 72, "kg")).toBe("+2,0 kg");
    expect(delta(25.31, 25.29, "%")).toBe("igual");
    expect(delta(26, 25, "%")).toBe("+1,0%");
    expect(delta(23, 22.5, "")).toBe("+0,5");
    expect(delta(23, null, "kg")).toBeNull();
  });
  it("perto do corte ganha casas, para o número não contradizer a faixa", () => {
    const r = (value: number) => ({ key: "bmi", unit: "", value, bands: [{ label: "x", from: null, to: 25 }, { label: "y", from: 25, to: null }] }) as Reading;
    expect([24.94, 24.96, 25, 25.04, 24.996].map((v) => readingText(r(v)))).toEqual(["24,9", "24,96", "25,0", "25,04", "24,996"]);
    expect(readingText({ ...r(0.849), key: "whr", bands: [{ label: "x", from: null, to: 0.85 }, { label: "y", from: 0.85, to: null }] })).toBe("0,849");
    expect(readingText({ ...r(80.5), key: "waist", unit: "cm" })).toBe("80,5 cm");
    // terminado em 5: 0,495 sairia 0,50, que já é da outra faixa
    const ratio = (value: number, edge: number, key: "whr" | "whtr") => readingText({ ...r(value), key, bands: [{ label: "x", from: null, to: edge }, { label: "y", from: edge, to: null }] });
    expect([ratio(792 / 1600, 0.5, "whtr"), ratio(952 / 1600, 0.6, "whtr"), ratio(845 / 1000, 0.85, "whr"), readingText(r(24.95))]).toEqual(["0,495", "0,595", "0,845", "24,95"]);
  });
  it("IMC: o texto acompanha a faixa, e a diferença sai com as casas que estão escritas", () => {
    const v = (bmi: number, bands = true) => ({ bmi, readings: bands ? [{ key: "bmi", unit: "", value: bmi, bands: [{ label: "x", from: null, to: 25 }, { label: "y", from: 25, to: null }] }] : [] }) as unknown as Parameters<typeof bmiText>[0];
    expect([bmiText(v(24.96)), bmiText(v(24.96, false)), bmiText(v(22))]).toEqual(["24,96", "25,0", "22,0"]);
    expect([bmiChange(v(24.96), v(25.02)), bmiChange(v(25), v(24.96)), bmiChange(v(26.6), v(27.2)), bmiChange(v(26.62), v(26.6)), bmiChange(v(26), undefined)]).toEqual(["-0,06", "+0,04", "-0,6", "igual", null]);
  });
});

it("lê o que a pessoa digita", () => {
  expect(["72,4", " 72.4 ", "72", "72,", ",5"].map(readDecimal)).toEqual([72.4, 72.4, 72, 72, 0.5]);
  expect(["", " ", ",", "1,2,3", "abc", "-3", "1e3", "72kg"].map(readDecimal)).toEqual(Array(8).fill(null));
});
