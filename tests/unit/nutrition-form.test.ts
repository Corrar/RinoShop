/** Do que foi digitado para o que é guardado, e os avisos de número estranho. */
import { describe, expect, it } from "vitest";
import { assessmentCore, assessmentSchema } from "@/lib/clients/types";
import { before, blankForm, dayError, doubt, foldsBlock, measuresSoFar, readAssessment, returnDay, toForm, type AssessForm } from "@/lib/nutrition/form";
import { fillMeals } from "@/lib/nutrition/meals";
import { readPlan } from "@/lib/nutrition/plan";

const form = (x: Partial<AssessForm> = {}): AssessForm => ({ ...blankForm("2026-12-30"), weight: "72,4", height: "165", ...x });
const errorsOf = (x: Partial<AssessForm>) => {
  const r = readAssessment(form(x));
  return r.ok ? null : r.errors;
};
const inputOf = (x: Partial<AssessForm>) => {
  const r = readAssessment(form(x));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return assessmentCore.parse(r.input);
};

describe("ler a avaliação", () => {
  it("vira gramas e milímetros; altura em metros também serve", () => {
    expect(inputOf({ waist: "80,5", arm: "28.5" })).toMatchObject({ weightG: 72_400, heightMm: 1650, waistMm: 805, armMm: 285, hipMm: null, fat: null });
    expect(inputOf({ height: "1,65" }).heightMm).toBe(1650);
  });
  it("peso e altura são obrigatórios; o que não é número ou é impossível aponta o campo", () => {
    expect(Object.keys(errorsOf({ weight: "", height: "" })!)).toEqual(["weight", "height"]);
    expect(Object.keys(errorsOf({ weight: "7o", waist: "900", hip: "abc" })!)).toEqual(["weight", "waist", "hip"]);
  });
  it("peso e altura que ninguém tem juntos não são guardados: 7 no lugar de 73, 65 no lugar de 165", () => {
    for (const x of [{ weight: "7" }, { height: "65" }]) expect(Object.keys(errorsOf(x)!)).toEqual(["weight", "height"]);
    // recém-nascido prematuro, magreza extrema e obesidade extrema passam
    for (const x of [{ weight: "1,2", height: "38" }, { weight: "25", height: "165" }, { weight: "300", height: "150" }]) expect(errorsOf(x)).toBeNull();
    expect(measuresSoFar(form({ weight: "7" }))).toBeNull();
  });
  it("gordura: bioimpedância, dobras com uma casa, e só o jeito escolhido vale", () => {
    expect(inputOf({ fat: "BIO", bio: "25,3", foldA: "10" }).fat).toEqual({ method: "BIO", pct10: 253 });
    expect(inputOf({ fat: "JP3", bio: "25,3", foldA: "12,5", foldB: "20", foldC: "31" }).fat).toEqual({ method: "JP3", folds: { a: 125, b: 200, c: 310 }, sex: null });
    expect(inputOf({ fat: "JP3", bio: "25,3" }).fat).toBeNull();
    expect(Object.keys(errorsOf({ fat: "JP3", foldA: "12" })!)).toEqual(["foldB", "foldC"]);
  });
  it("conduta com quebra de linha do Windows não passa do limite nem muda", () => {
    expect(inputOf({ conduct: "a\r\nb" }).conduct).toBe("a\nb");
    expect(inputOf({ conduct: "x\r\n".repeat(2000).slice(0, -2) }).conduct.length).toBe(3999);
    expect(errorsOf({ conduct: "x".repeat(4001) })).toHaveProperty("conduct");
  });
  it("abrir para corrigir e salvar sem mexer dá o mesmo registro", () => {
    const a = assessmentSchema.parse({ weightG: 72_450, heightMm: 1655, waistMm: 805, fat: { method: "JP3", folds: { a: 125, b: 200, c: 310 } }, conduct: "Beber água" });
    const r = readAssessment(toForm(a, "2026-12-01"));
    expect(r.ok && assessmentCore.parse(r.input)).toEqual(assessmentCore.parse(a));
  });
});

it("calcula enquanto digita: campo com erro conta como vazio", () => {
  expect(measuresSoFar(form({ waist: "abc", fat: "JP3", foldA: "12" }))).toMatchObject({ weightG: 72_400, heightMm: 1650, waistMm: null, fat: null });
  expect(measuresSoFar(form({ waist: "80" }))).toMatchObject({ waistMm: 800 });
  expect(measuresSoFar(form({ weight: "" }))).toBeNull();
  expect(measuresSoFar(form({ height: "16" }))).toBeNull();
});

describe("dia da consulta", () => {
  it("não aceita depois de hoje, antes de nascer nem dia que não existe", () => {
    expect(dayError("2026-12-30", "2026-12-30", null)).toBeNull();
    expect(dayError("2026-12-31", "2026-12-30", null)).toBeTruthy();
    expect(dayError("2026-02-30", "2026-12-30", null)).toBeTruthy();
    expect(dayError("", "2026-12-30", null)).toBeTruthy();
    expect(dayError("1989-01-01", "2026-12-30", "1990-05-10")).toBeTruthy();
  });
  it("voltar em conta a partir do dia da consulta", () => {
    expect(returnDay("30", "2026-12-20")).toBe("2027-01-19");
    expect(returnDay("0", "2026-12-20")).toBeNull();
    expect(returnDay("", "2026-12-20")).toBeUndefined();
    expect(returnDay("99", "2026-12-20")).toBeUndefined();
  });
});

describe("anterior e avisos", () => {
  const rec = (day: string, x: object) => ({ day, a: assessmentSchema.parse({ weightG: 70_000, heightMm: 1650, ...x }) });
  const past = [rec("2026-12-01", { weightG: 72_000 }), rec("2026-10-01", { weightG: 75_000, waistMm: 900 })];
  it("a mais recente até o dia escolhido que tem aquela medida", () => {
    expect(before(past, "2026-12-30", "weight")).toBe(72);
    expect(before(past, "2026-11-01", "weight")).toBe(75);
    expect(before(past, "2026-12-30", "waist")).toBe(90);
    expect(before(past, "2026-12-30", "hip")).toBeNull();
    expect(before(past, "2026-09-01", "weight")).toBeNull();
  });
  it("número pouco comum ou diferença grande avisa; normal, não", () => {
    expect(doubt("weight", 27, null, 30)).toContain("pouco comum");
    expect(doubt("weight", 27, null, 8)).toBeNull();
    expect(doubt("weight", 27, 72, 30)).toBeTruthy();
    expect(doubt("weight", 60, 72, 30)).toContain("12,0 kg");
    expect(doubt("weight", 70, 72, 30)).toBeNull();
    expect(doubt("height", 156, 165, 30)).toContain("9");
    expect(doubt("height", 156, 150, 12)).toBeNull();
    expect(doubt("waist", 80.5, 82, 30)).toBeNull();
  });
});

it("dobras: diz o que falta para poder usar", () => {
  expect(foldsBlock({ birth: "1990-01-01", sex: "F", pregnant: false })).toBeNull();
  expect(foldsBlock({ birth: "1990-01-01", sex: null, pregnant: false })).toContain("sexo");
  expect(foldsBlock({ birth: null, sex: "F", pregnant: false })).toContain("nascimento");
  expect(foldsBlock({ birth: "1990-01-01", sex: "F", pregnant: true })).toContain("gestação");
});

describe("plano", () => {
  const meal = (x: object = {}) => ({ time: "07:00", name: "Café da manhã", text: "1 ovo", swap: "", ...x });
  it("refeição em branco não entra; sem nada escrito não salva", () => {
    const r = readPlan(JSON.stringify([meal(), meal({ name: "Ceia", text: " " })]), "beber água\r\n");
    expect(r.ok && r.input.meals.map((m) => m.name)).toEqual(["Café da manhã"]);
    expect(r.ok && r.input.notes).toBe("beber água");
    expect(readPlan("[]", "").ok).toBe(false);
    expect(readPlan(JSON.stringify([meal({ text: "" })]), "").ok).toBe(false);
  });
  it("refeição sem nome, hora torta, texto demais ou lixo: recusa", () => {
    expect(readPlan(JSON.stringify([meal({ name: " " })]), "").ok).toBe(false);
    expect(readPlan(JSON.stringify([meal({ time: "99:99" })]), "").ok).toBe(false);
    expect(readPlan(JSON.stringify([meal({ time: "" })]), "").ok).toBe(true);
    expect(readPlan(JSON.stringify([meal({ text: "x".repeat(1501) })]), "").ok).toBe(false);
    expect(readPlan("{", "").ok).toBe(false);
    expect(readPlan("null", "").ok).toBe(false);
    expect(readPlan(JSON.stringify(Array(13).fill(meal())), "").ok).toBe(false);
  });
  it("plano novo já vem com as refeições do dia, em branco", () => {
    expect(fillMeals().length).toBe(5);
    expect(fillMeals().every((m) => m.name && !m.text)).toBe(true);
  });
});
