import { addDays } from "@/lib/calendar-grid";
import type { AssessmentInput } from "@/lib/clients/types";
import { cleanMultiline } from "@/lib/multiline";
import { bmi, type Measures, type Person } from "./calc";
import { num, readDecimal } from "./format";

/** Tela de avaliar: campos, leitura do que foi digitado (igual na tela e no servidor), valor anterior e avisos. Puro. */

type Unit = "kg" | "cm" | "%" | "mm";
type FieldInfo = {
  label: string;
  unit: Unit;
  /** fora disto não é guardado (os mesmos limites de lib/clients/types) */
  limits: [number, number];
  /** fora disto, num adulto, a tela pede para conferir */
  usual: [number, number];
  /** mudança desde a anterior que a tela pede para conferir; no peso, em % */
  jump: number;
};
export const FIELDS = {
  weight: { label: "Peso", unit: "kg", limits: [1, 500], usual: [35, 220], jump: 10 },
  height: { label: "Altura", unit: "cm", limits: [30, 260], usual: [135, 210], jump: 3 },
  waist: { label: "Cintura", unit: "cm", limits: [1, 400], usual: [50, 170], jump: 12 },
  hip: { label: "Quadril", unit: "cm", limits: [1, 400], usual: [60, 180], jump: 12 },
  arm: { label: "Braço", unit: "cm", limits: [1, 400], usual: [15, 60], jump: 6 },
  abdomen: { label: "Abdome", unit: "cm", limits: [1, 400], usual: [50, 180], jump: 12 },
  thigh: { label: "Coxa", unit: "cm", limits: [1, 400], usual: [30, 100], jump: 8 },
  calf: { label: "Panturrilha", unit: "cm", limits: [1, 400], usual: [20, 65], jump: 6 },
  bio: { label: "% de gordura", unit: "%", limits: [2, 75], usual: [5, 60], jump: 8 },
  foldA: { label: "Dobra 1", unit: "mm", limits: [1, 120], usual: [3, 70], jump: 15 },
  foldB: { label: "Dobra 2", unit: "mm", limits: [1, 120], usual: [3, 70], jump: 15 },
  foldC: { label: "Dobra 3", unit: "mm", limits: [1, 120], usual: [3, 70], jump: 15 },
} satisfies Record<string, FieldInfo>;
export type NumKey = keyof typeof FIELDS;

const TAPE = [["waist", "waistMm"], ["hip", "hipMm"], ["arm", "armMm"], ["abdomen", "abdomenMm"], ["thigh", "thighMm"], ["calf", "calfMm"]] as const;
const FOLDS = [["foldA", "a"], ["foldB", "b"], ["foldC", "c"]] as const;
/** Pollock 3: as dobras de cada sexo, na ordem em que são guardadas */
export const FOLD_NAMES = { F: ["Tríceps", "Supra-ilíaca", "Coxa"], M: ["Peitoral", "Abdome", "Coxa"] } as const;

export type FatChoice = "BIO" | "JP3";
export type AssessForm = Record<NumKey, string> & { day: string; fat: FatChoice; conduct: string };
/** Avaliação de outro dia, só com as medidas */
export type Past = { day: string; a: Measures };

export const CONDUCT_MAX = 4000;
export const blankForm = (day: string): AssessForm => ({ day, weight: "", height: "", waist: "", hip: "", arm: "", abdomen: "", thigh: "", calf: "", fat: "BIO", bio: "", foldA: "", foldB: "", foldC: "", conduct: "" });

/** 72450 g vira "72,45": o que já está guardado volta para o campo sem perder casa */
const typed = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

/** O valor guardado, na unidade do campo */
export function valueOf(a: Measures, key: NumKey): number | null {
  if (key === "weight") return a.weightG / 1000;
  if (key === "height") return a.heightMm / 10;
  if (key === "bio") return a.fat?.method === "BIO" ? a.fat.pct10 / 10 : null;
  const fold = FOLDS.find(([k]) => k === key);
  if (fold) return a.fat?.method === "JP3" ? a.fat.folds[fold[1]] / 10 : null;
  const mm = a[TAPE.find(([k]) => k === key)![1]];
  return mm === null ? null : mm / 10;
}

export function toForm(a: Measures & { conduct: string }, day: string): AssessForm {
  const form = { ...blankForm(day), fat: a.fat?.method ?? "BIO", conduct: a.conduct };
  for (const key of Object.keys(FIELDS) as NumKey[]) form[key] = typed(valueOf(a, key));
  return form;
}

/** Fora disto ninguém tem os dois números juntos, nem bebê: um deles foi digitado errado (7 no lugar de 73) */
const BMI_POSSIBLE = [7, 150] as const;

/** Altura digitada em metros (1,65) vira centímetros */
export const heightCm = (n: number): number => (n < 3 ? Math.round(n * 1000) / 10 : n);

type Read = { ok: true; input: AssessmentInput } | { ok: false; errors: Record<string, string[]> };

export function readAssessment(form: AssessForm): Read {
  const errors: Record<string, string[]> = {};
  const read = (key: NumKey, required = false): number | null => {
    const text = form[key].trim();
    const { label, unit, limits } = FIELDS[key];
    if (!text) {
      if (required) errors[key] = [`Preencha: ${label.toLowerCase()}.`];
      return null;
    }
    const raw = readDecimal(text);
    const n = raw !== null && key === "height" ? heightCm(raw) : raw;
    if (n === null) errors[key] = ["Só números."];
    else if (n < limits[0] || n > limits[1]) errors[key] = [`De ${limits[0]} a ${limits[1]} ${unit}.`];
    return n;
  };
  const tenths = (n: number | null) => (n === null ? null : Math.round(n * 10));

  const weight = read("weight", true);
  const height = read("height", true);
  if (weight !== null && height !== null && !errors.weight && !errors.height) {
    const both = bmi(weight * 1000, height * 10);
    if (both < BMI_POSSIBLE[0] || both > BMI_POSSIBLE[1]) Object.assign(errors, { weight: ["Confira o peso."], height: ["Confira a altura."] });
  }
  const tape = Object.fromEntries(TAPE.map(([key, field]) => [field, tenths(read(key))]));
  let fat: AssessmentInput["fat"] = null;
  if (form.fat === "BIO") {
    const pct10 = tenths(read("bio"));
    if (pct10 !== null) fat = { method: "BIO", pct10 };
  } else if (FOLDS.some(([key]) => form[key].trim())) {
    const [a, b, c] = FOLDS.map(([key]) => tenths(read(key, true)) ?? 0);
    for (const [key] of FOLDS) if (!form[key].trim()) errors[key] = ["Faltou esta dobra."];
    fat = { method: "JP3", folds: { a, b, c } };
  }
  const conduct = cleanMultiline(form.conduct);
  if (conduct.length > CONDUCT_MAX) errors.conduct = [`Até ${CONDUCT_MAX} letras.`];

  if (weight === null || height === null || Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, input: { weightG: Math.round(weight * 1000), heightMm: Math.round(height * 10), ...tape, fat, conduct } };
}

/** O que já dá para calcular enquanto ela digita: campo com erro conta como vazio. Sem peso ou altura: null */
export function measuresSoFar(form: AssessForm): Measures | null {
  const first = readAssessment(form);
  let input = first.ok ? first.input : null;
  if (!first.ok) {
    const clean = { ...form, conduct: "" };
    const bad = Object.keys(first.errors) as (keyof AssessForm)[];
    if (bad.some((k) => k.startsWith("fold"))) Object.assign(clean, { foldA: "", foldB: "", foldC: "" });
    for (const k of bad) if (k in FIELDS) clean[k as NumKey] = "";
    const again = readAssessment(clean);
    input = again.ok ? again.input : null;
  }
  if (!input) return null;
  const { weightG, heightMm, waistMm = null, hipMm = null, armMm = null, abdomenMm = null, thighMm = null, calfMm = null, fat = null } = input;
  return { weightG, heightMm, waistMm, hipMm, armMm, abdomenMm, thighMm, calfMm, fat };
}

/* ------------------------------ dia e retorno ------------------------------ */

const realDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T12:00:00Z`)) && addDays(day, 0) === day;

export function dayError(day: string, today: string, birth: string | null): string | null {
  if (!realDay(day) || day < "1900-01-01") return "Escolha o dia.";
  if (day > today) return "O dia não pode ser depois de hoje.";
  return birth && day < birth ? "Esse dia é antes do nascimento." : null;
}

/** "0" = não marcar */
export const RETURN_CHOICES = ["15", "30", "45", "60", "0"] as const;
/** Dia do retorno. null tira o que está marcado; undefined não mexe (nada escolhido) */
export function returnDay(choice: string, day: string): string | null | undefined {
  if (!(RETURN_CHOICES as readonly string[]).includes(choice)) return undefined;
  return choice === "0" ? null : addDays(day, Number(choice));
}

type Decided = { day: string; data: { back: { set: string | null } | null; voidedAt: string | null } };
/** O prazo que já vem marcado: o do retorno que está valendo ou, sem ele, o último que ela escolheu para a pessoa */
export function lastReturn(c: { lastSeenOn: string | null; returnOn: string | null }, records: readonly Decided[]): string {
  const known = (from: string, to: string) => RETURN_CHOICES.find((n) => n !== "0" && addDays(from, Number(n)) === to);
  const now = c.lastSeenOn && c.returnOn && known(c.lastSeenOn, c.returnOn);
  if (now) return now;
  const last = records.find((r) => !r.data.voidedAt && r.data.back);
  return (last?.data.back?.set && known(last.day, last.data.back.set)) || "0";
}

/** A sugestão não marca data que já passou: avaliação antiga lançada agora poria a pessoa na fila para chamar sem ninguém pedir */
export const freshBack = (choice: string, day: string, today: string): string => ((returnDay(choice, day) ?? today) < today ? "0" : choice);

/* ------------------------------ anterior e avisos ------------------------------ */

/** Último valor daquela medida até o dia da consulta. `past`: da mais nova para a mais antiga */
export function before(past: readonly Past[], day: string, key: NumKey): number | null {
  for (const p of past) {
    const v = p.day <= day ? valueOf(p.a, key) : null;
    if (v !== null) return v;
  }
  return null;
}

/** Pedido para conferir o número. Não impede de salvar */
export function doubt(key: NumKey, value: number, was: number | null, age: number | null): string | null {
  const { unit, usual, jump } = FIELDS[key];
  if (was !== null) {
    const change = Math.abs(value - was);
    const growing = key === "height" && age !== null && age < 20 && value > was;
    if (!growing && change >= (key === "weight" ? (was * jump) / 100 : jump)) return `Confira: mudou ${num(change, 1)} ${unit}.`;
  }
  const child = age !== null && age < 18;
  return value > usual[1] || (value < usual[0] && !child) ? "Confira: valor pouco comum." : null;
}

/** Por que os números saem sem a faixa da tabela. null = têm faixa */
export function noBandsReason(c: Person, age: number | null): string | null {
  if (c.pregnant) return "Gestante: só os números, sem classificação.";
  if (age === null) return "Preencha o nascimento na ficha para ver a faixa.";
  return age < 20 ? "Menor de 20 anos: só os números, sem classificação." : null;
}

/** Por que as dobras não servem para esta pessoa. null = servem */
export function foldsBlock(c: Person): string | null {
  if (c.pregnant) return "A fórmula das dobras não vale na gestação.";
  if (!c.sex && !c.birth) return "Preencha o sexo e o nascimento na ficha para usar as dobras.";
  if (!c.sex) return "Preencha o sexo na ficha para usar as dobras.";
  return c.birth ? null : "Preencha o nascimento na ficha para usar as dobras.";
}
