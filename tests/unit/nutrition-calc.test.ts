/** Contas da avaliação. Os números vêm dos exemplos conferidos nas fontes citadas em src/lib/nutrition/calc.ts. */
import { describe, expect, it } from "vitest";
import { assessmentSchema, clientDataSchema, type AssessmentInput } from "@/lib/clients/types";
import { ageOn, assess, bmi, fatPct, foldsNote, foldsStale } from "@/lib/nutrition/calc";

const DAY = "2026-12-30";
const born = (age: number) => `${2026 - age}-01-15`;
const a = (x: Partial<AssessmentInput> = {}) => assessmentSchema.parse({ weightG: 70_000, heightMm: 1750, ...x });
const who = (age: number | null, sex: "F" | "M" | null = "F", pregnant = false) => clientDataSchema.parse({ birth: age === null ? null : born(age), sex, pregnant });
const jp3 = (sum: number) => {
  const third = Math.floor((sum * 10) / 3);
  return { method: "JP3" as const, folds: { a: third, b: third, c: sum * 10 - 2 * third } };
};
/** nome da faixa em que a leitura caiu */
const band = (v: ReturnType<typeof assess>, key: string) => {
  const r = v.readings.find((x) => x.key === key);
  return r ? (r.band === null ? null : r.bands[r.band].label) : undefined;
};

describe("idade no dia", () => {
  it("muda no aniversário, e em 29 de fevereiro muda em 1º de março", () => {
    expect(ageOn("1990-05-10", "2026-05-09")).toBe(35);
    expect(ageOn("1990-05-10", "2026-05-10")).toBe(36);
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
    expect(ageOn("2000-02-29", "2026-03-01")).toBe(26);
  });
  it("sem data ou nascendo depois: sem idade", () => {
    expect(ageOn(null, DAY)).toBeNull();
    expect(ageOn("2027-01-01", DAY)).toBeNull();
  });
});

describe("IMC", () => {
  it("bate com os exemplos", () => {
    expect(bmi(70_000, 1750)).toBeCloseTo(22.857, 3);
    expect(bmi(85_000, 1650)).toBeCloseTo(31.221, 3);
    expect(bmi(56_320, 1600)).toBe(22);
  });
  it.each([
    [18.49, "Baixo peso"], [18.5, "Eutrofia"], [24.99, "Eutrofia"], [25, "Sobrepeso"], [29.99, "Sobrepeso"],
    [30, "Obesidade I"], [35, "Obesidade II"], [40, "Obesidade III"],
  ])("adulto com %s: %s", (value, label) => {
    // altura de 2 m: IMC = kg / 4
    expect(band(assess(a({ weightG: value * 4000, heightMm: 2000 }), DAY, who(30)), "bmi")).toBe(label);
  });
  it.each([[21, "Baixo peso"], [22, "Baixo peso"], [22.01, "Eutrofia"], [26.99, "Eutrofia"], [27, "Sobrepeso"], [41, "Sobrepeso"]])("60 anos ou mais com %s: %s", (value, label) => {
    expect(band(assess(a({ weightG: value * 4000, heightMm: 2000 }), DAY, who(60)), "bmi")).toBe(label);
  });
  it("a tabela muda no dia em que faz 60", () => {
    const x = a({ weightG: 84_000, heightMm: 2000 });
    const c = clientDataSchema.parse({ birth: "1966-12-30" });
    expect(band(assess(x, "2026-12-29", c), "bmi")).toBe("Eutrofia");
    expect(band(assess(x, "2026-12-30", c), "bmi")).toBe("Baixo peso");
  });
  it("não usa o sexo", () => expect(band(assess(a(), DAY, who(30, null)), "bmi")).toBe("Eutrofia"));
});

describe("quem não é classificado", () => {
  const full = a({ waistMm: 900, hipMm: 1000 });
  it.each([
    ["menor de 20", who(19)],
    ["gestante", who(30, "F", true)],
    ["sem nascimento", who(null)],
  ])("%s: só os números", (_, c) => {
    const v = assess(full, DAY, c);
    expect(v.readings).toEqual([]);
    expect(v.healthyKg).toBeNull();
    expect(v.bmi).toBeCloseTo(22.857, 3);
    expect(v.waistCm).toBe(90);
  });
  it("sem sexo: ficam as leituras que não dependem dele", () => {
    expect(assess(full, DAY, who(30, null)).readings.map((r) => r.key)).toEqual(["bmi", "whtr"]);
  });
});

describe("cintura", () => {
  const waist = (cm: number, sex: "F" | "M") => band(assess(a({ waistMm: Math.round(cm * 10) }), DAY, who(30, sex)), "waist");
  it("cortes de cada sexo", () => {
    expect([79.9, 80, 87.9, 88].map((x) => waist(x, "F"))).toEqual(["Sem risco aumentado", "Risco aumentado", "Risco aumentado", "Risco muito aumentado"]);
    expect([93.9, 94, 101.9, 102].map((x) => waist(x, "M"))).toEqual(["Sem risco aumentado", "Risco aumentado", "Risco aumentado", "Risco muito aumentado"]);
  });
  it("cintura e quadril", () => {
    const whr = (w: number, h: number, sex: "F" | "M") => band(assess(a({ waistMm: w * 10, hipMm: h * 10 }), DAY, who(30, sex)), "whr");
    expect([whr(94, 100, "M"), whr(90, 100, "M"), whr(82, 104, "F"), whr(85, 100, "F")]).toEqual(["Risco aumentado", "Risco aumentado", "Sem risco aumentado", "Risco aumentado"]);
  });
  it("cintura e altura: abaixo de 0,40 a tabela não diz nada, e com IMC de 35 ou mais ela não vale", () => {
    const whtr = (w: number, h: number) => band(assess(a({ waistMm: w * 10, heightMm: h * 10 }), DAY, who(30)), "whtr");
    expect([whtr(94, 175), whtr(80, 165), whtr(80, 160), whtr(96, 160), whtr(60, 170)]).toEqual(["Risco aumentado", "Saudável", "Risco aumentado", "Risco alto", null]);
    expect(band(assess(a({ weightG: 140_000, heightMm: 2000, waistMm: 1200 }), DAY, who(30)), "whtr")).toBeUndefined();
  });
});

describe("% de gordura", () => {
  it("Pollock 3 com Siri bate com os exemplos", () => {
    expect(fatPct(a({ fat: jp3(45) }), { sex: "M", age: 30 })).toBeCloseTo(13.61, 2);
    expect(fatPct(a({ fat: jp3(75) }), { sex: "M", age: 45 })).toBeCloseTo(23.78, 2);
    expect(fatPct(a({ fat: jp3(60) }), { sex: "F", age: 28 })).toBeCloseTo(24.0, 2);
    expect(fatPct(a({ fat: jp3(85) }), { sex: "F", age: 40 })).toBeCloseTo(32.39, 2);
  });
  it("sem sexo ou idade não calcula; bioimpedância vale como o aparelho mostrou", () => {
    expect(fatPct(a({ fat: jp3(45) }), { sex: null, age: 30 })).toBeNull();
    expect(fatPct(a({ fat: jp3(45) }), { sex: "M", age: null })).toBeNull();
    expect(fatPct(a({ fat: { method: "BIO", pct10: 253 } }), { sex: null, age: null })).toBe(25.3);
    expect(fatPct(a(), { sex: "M", age: 30 })).toBeNull();
  });
  it("sexo corrigido na ficha: as dobras de antes não entram na outra equação", () => {
    const x = a({ fat: { ...jp3(75), sex: "F" } });
    expect([foldsStale(x.fat, "M"), foldsStale(x.fat, "F"), foldsStale(x.fat, null), foldsStale(a({ fat: jp3(75) }).fat, "M"), foldsStale(null, "M")]).toEqual([true, false, false, false, false]);
    expect(assess(x, DAY, who(36, "M")).fatPct).toBeNull();
    expect(assess(x, DAY, who(36, "F")).fatPct).not.toBeNull();
  });
  it("gestante no dia da avaliação: mudar a ficha depois não muda as contas", () => {
    const folds = { ...jp3(60), sex: "F" as const };
    const then = assess(a({ pregnant: true, fat: folds }), DAY, who(30));
    expect([then.readings, then.fatPct]).toEqual([[], null]);
    const before = assess(a({ pregnant: false, fat: folds }), DAY, who(30, "F", true));
    expect(band(before, "bmi")).toBe("Eutrofia");
    expect(before.fatPct).not.toBeNull();
  });
  it("soma alta demais, em que a fórmula volta a cair: não calcula", () => {
    expect(fatPct(a({ fat: jp3(215) }), { sex: "F", age: 30 })).not.toBeNull();
    expect(fatPct(a({ fat: jp3(217) }), { sex: "F", age: 30 })).toBeNull();
    expect(fatPct(a({ fat: jp3(217) }), { sex: "M", age: 30 })).not.toBeNull();
    expect(fatPct(a({ fat: jp3(259) }), { sex: "M", age: 30 })).toBeNull();
  });
  it("fora da idade validada calcula e avisa", () => {
    expect(fatPct(a({ fat: jp3(60) }), { sex: "F", age: 56 })).not.toBeNull();
    expect(foldsNote({ sex: "F", age: 56 })).toContain("18 a 55");
    expect(foldsNote({ sex: "M", age: 62 })).toContain("18 a 61");
    expect([foldsNote({ sex: "F", age: 55 }), foldsNote({ sex: "M", age: 61 }), foldsNote({ sex: "M", age: 18 })]).toEqual([null, null, null]);
  });
  it("massa gorda e magra somam o peso; gestante não usa dobras", () => {
    const v = assess(a({ weightG: 80_000, fat: { method: "BIO", pct10: 200 } }), DAY, who(30));
    expect([v.fatKg, v.leanKg, v.fatMethod]).toEqual([16, 64, "BIO"]);
    const p = assess(a({ fat: jp3(60) }), DAY, who(30, "F", true));
    expect([p.fatPct, p.fatKg, p.leanKg, p.fatMethod]).toEqual([null, null, null, null]);
  });
});

it("faixa saudável de peso: adulto e 60 ou mais", () => {
  const kg = (h: number, age: number) => assess(a({ heightMm: h }), DAY, who(age)).healthyKg!.map((x) => x.toFixed(1));
  expect([kg(1700, 30), kg(1600, 30), kg(1600, 60), kg(1700, 60)]).toEqual([["53.5", "72.0"], ["47.4", "63.7"], ["56.3", "69.1"], ["63.6", "78.0"]]);
});

it("as outras medidas entram só quando existem", () => {
  expect(assess(a({ armMm: 285, calfMm: 360 }), DAY, who(30)).measures).toEqual([{ label: "Braço", cm: 28.5 }, { label: "Panturrilha", cm: 36 }]);
});
