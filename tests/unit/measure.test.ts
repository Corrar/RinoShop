import { describe, expect, it } from "vitest";
import {
  AMOUNT_MAX, UNIT, amountInput, amountText, brokenMeasure, defaultMeasure, isMeasurePart, maxAmount, measureOption, measuredPrice, needsWeighing, parseAmount, parseMeasure,
  perAmount, readItemMeasure, servesText, snapAmount, validAmount, weighsTooLittle, weighsTooMuch, type Measure,
} from "@/lib/measure";

const kg: Measure = { unit: "kg", min: 1000, step: 500, weigh: true, serves: 10 };

describe("medida do produto", () => {
  it("lê o que está no banco e recusa o que está estragado", () => {
    expect(parseMeasure(kg)).toEqual(kg);
    expect(parseMeasure({ unit: "kg", min: 1000, step: 500 })).toEqual({ unit: "kg", min: 1000, step: 500, weigh: false });
    expect(parseMeasure({ ...kg, serves: 0 })).toEqual({ unit: "kg", min: 1000, step: 500, weigh: true });
    for (const v of [null, undefined, "kg", [], {}, { ...kg, unit: "arroba" }, { ...kg, min: 0 }, { ...kg, step: 0.5 }, { ...kg, min: AMOUNT_MAX + 1 }]) expect(parseMeasure(v)).toBeNull();
  });
  it("pesa por padrão em kg, 100 g e m²; hora e diária não", () => {
    expect((Object.keys(UNIT) as (keyof typeof UNIT)[]).filter((u) => defaultMeasure(u).weigh)).toEqual(["kg", "100g", "m2"]);
  });
  it("quantidade: mínimo, passo e máximo", () => {
    expect(snapAmount(kg, undefined)).toBe(1000);
    expect(snapAmount(kg, 10)).toBe(1000);
    expect(snapAmount(kg, 1501)).toBe(2000);
    expect(snapAmount(kg, 9e9)).toBe(500_000);
    const odd = { min: 700, step: 1100 };
    expect(maxAmount(odd)).toBeLessThanOrEqual(AMOUNT_MAX);
    expect(validAmount(odd, maxAmount(odd))).toBe(true);
    expect(validAmount(kg, 2500)).toBe(true);
    for (const a of [2200, 500, 2000.5, "2000", null, Number.NaN, 501_000]) expect(validAmount(kg, a)).toBe(false);
  });
  it("escreve a quantidade como se fala", () => {
    expect(amountText("kg", 2500)).toBe("2,5 kg");
    expect(amountText("kg", 2150)).toBe("2,15 kg");
    expect(amountText("100g", 3000)).toBe("300 g");
    expect(amountText("m", 1000)).toBe("1 metro");
    expect(amountText("diaria", 3000)).toBe("3 diárias");
    expect(servesText(kg, 2000)).toBe("Serve cerca de 20 pessoas");
    expect(servesText({ ...kg, serves: undefined }, 2000)).toBeNull();
  });
  it("lê o peso digitado e devolve para o campo", () => {
    expect(parseAmount("kg", "2,150")).toBe(2150);
    expect(parseAmount("kg", " 2.15 ")).toBe(2150);
    expect(parseAmount("100g", "320")).toBe(3200);
    // em gramas o ponto é de milhar: 1.500 g não é um grama e meio
    expect(parseAmount("100g", "1.500")).toBe(15_000);
    for (const t of ["", "0", "abc", "2,1505", "-1", "1,2,3"]) expect(parseAmount("kg", t)).toBeNull();
    expect(amountInput("kg", 2150)).toBe("2,15");
    expect(amountInput("100g", 15_000)).toBe("1500");
  });
});

describe("contas", () => {
  it("arredonda ao centavo", () => {
    expect(perAmount(3333, 1500)).toBe(5000); // 49,995
    expect(perAmount(1, 499)).toBe(0);
    expect(perAmount(1, 500)).toBe(1);
  });
  it("telas 12 e 13: 2 kg por 205,00 e, com 2,150 kg, 218,50", () => {
    // leitinho com morango 75/kg = base 60 + 15; pasta americana 15/kg; topo 25 uma vez só
    const picked = [{ price: 1500, per: true }, { price: 1500, per: true }, { price: 2500 }];
    expect(measuredPrice(6000, picked, 2000)).toBe(20_500);
    expect(measuredPrice(6000, picked, 2150)).toBe(21_850);
  });
  it("sabor de R$ 90/kg e topo de R$ 25: os mesmos totais", () => {
    const picked = [{ price: 3000, per: true }, { price: 2500 }];
    expect(measuredPrice(6000, picked, 2000)).toBe(20_500);
    expect(measuredPrice(6000, picked, 2150)).toBe(21_850);
  });
  it("mais de 15% acima pede para combinar (15% certos ainda não)", () => {
    expect(weighsTooMuch(2000, 2300)).toBe(false);
    expect(weighsTooMuch(2000, 2301)).toBe(true);
    for (let a = 100; a < 20_000; a += 100) expect(weighsTooMuch(a, (a * 115) / 100)).toBe(false);
  });
});

it("menos da metade do pedido pede para conferir (a metade certa ainda não)", () => {
  expect(weighsTooLittle(2000, 1000)).toBe(false);
  expect(weighsTooLittle(2000, 999)).toBe(true);
});

it("medida estragada não é o mesmo que não ter medida", () => {
  expect([null, undefined, defaultMeasure("kg")].map(brokenMeasure)).toEqual([false, false, false]);
  expect([{}, "kg", [], { unit: "kg" }, { unit: "arroba", min: 1, step: 1 }].map(brokenMeasure)).toEqual([true, true, true, true, true]);
});

describe("medida no pedido", () => {
  const m = { unit: "kg" as const, asked: 2000, amount: 2000, rate: 6000, weigh: true };
  it("vai como uma escolha e diz o que foi pedido depois de pesar", () => {
    expect(measureOption(m)).toEqual({ id: "med_amount", group: "Peso", name: "2 kg", price: 0 });
    expect(measureOption({ ...m, amount: 2150, done: true }).name).toBe("2,15 kg (pediu 2 kg)");
    expect(isMeasurePart("med_amount")).toBe(true);
    expect(isMeasurePart("medio")).toBe(false);
  });
  it("lê do banco e sabe o que falta pesar", () => {
    expect(readItemMeasure({ ...m, done: true, x: 1 })).toEqual({ ...m, done: true });
    expect(readItemMeasure({ ...m, amount: 0 })).toBeNull();
    expect(readItemMeasure(null)).toBeNull();
    expect(needsWeighing([{}, { measure: m }])).toBe(true);
    expect(needsWeighing([{ measure: { ...m, done: true } }, { measure: { ...m, weigh: false } }, { measure: null }])).toBe(false);
  });
});
