/**
 * Contas da avaliação nutricional. Puro: serve à tela, ao relatório e aos testes.
 * Tudo é calculado e classificado com o valor cheio; o arredondamento é só da tela (format.ts).
 * Menor de 20 anos e gestante têm tabelas próprias, que o app não tem: para eles saem só os números.
 */
import type { Assessment, AssessmentInput, ClientData } from "@/lib/clients/types";

/** Do `from` (inclusive) até antes de `to`. Exceção: na tabela de 60 anos ou mais, 22 ainda é baixo peso */
export type Band = { label: string; from: number | null; to: number | null };
export type Reading = {
  key: "bmi" | "waist" | "whr" | "whtr";
  label: string;
  value: number;
  unit: string;
  bands: Band[];
  /** null: a tabela não fala deste valor */
  band: number | null;
  source: string;
};
export type AssessmentView = {
  day: string;
  age: number | null;
  weightKg: number;
  heightCm: number;
  bmi: number;
  fatPct: number | null;
  fatMethod: "BIO" | "JP3" | null;
  fatKg: number | null;
  leanKg: number | null;
  waistCm: number | null;
  hipCm: number | null;
  measures: { label: string; cm: number }[];
  readings: Reading[];
  healthyKg: [number, number] | null;
};
/** Só as medidas: a tela calcula antes de haver registro guardado */
export type Measures = Pick<Assessment, "weightG" | "heightMm" | "waistMm" | "hipMm" | "armMm" | "abdomenMm" | "thighMm" | "calfMm"> & { fat: NonNullable<AssessmentInput["fat"]> | null; pregnant?: boolean | null };
/** O que a conta precisa saber da pessoa */
export type Person = Pick<ClientData, "birth" | "sex" | "pregnant">;
type Sex = "F" | "M";
type Who = { sex: Sex | null; age: number | null };

/* ------------------------------ tabelas ------------------------------ */

const MS = "Ministério da Saúde, Caderno de Atenção Básica 38";
const ADULT = 20;
const ELDER = 60;

/** 20 a 59 anos. Caderno 38, Quadro 1: https://goias.gov.br/saude/wp-content/uploads/sites/34/2012/12/caderno_38-533.pdf */
const BMI_ADULT: Band[] = [
  { label: "Baixo peso", from: null, to: 18.5 },
  { label: "Eutrofia", from: 18.5, to: 25 },
  { label: "Sobrepeso", from: 25, to: 30 },
  { label: "Obesidade I", from: 30, to: 35 },
  { label: "Obesidade II", from: 35, to: 40 },
  { label: "Obesidade III", from: 40, to: null },
];
/** 60 anos ou mais: até 22 (inclusive) é baixo peso. Caderno 38, Quadro 3, p. 53 (mesmo link) */
const BMI_ELDER: Band[] = [
  { label: "Baixo peso", from: null, to: 22 },
  { label: "Eutrofia", from: 22, to: 27 },
  { label: "Sobrepeso", from: 27, to: null },
];
/** Caderno 38, Quadro 9, p. 68, e os dois níveis da OMS: https://pmc.ncbi.nlm.nih.gov/articles/PMC7231748/table/T4 */
const waistBands = (risk: number, high: number): Band[] => [
  { label: "Sem risco aumentado", from: null, to: risk },
  { label: "Risco aumentado", from: risk, to: high },
  { label: "Risco muito aumentado", from: high, to: null },
];
const WAIST: Record<Sex, Band[]> = { M: waistBands(94, 102), F: waistBands(80, 88) };
/** Cortes da OMS: https://www.mdcalc.com/calc/10658/waist-to-hip-ratio */
const whrBands = (risk: number): Band[] => [
  { label: "Sem risco aumentado", from: null, to: risk },
  { label: "Risco aumentado", from: risk, to: null },
];
const WHR: Record<Sex, Band[]> = { M: whrBands(0.9), F: whrBands(0.85) };
/** Só para IMC abaixo de 35. NICE NG246: https://www.nice.org.uk/guidance/ng246/chapter/Identifying-and-assessing-overweight-obesity-and-central-adiposity */
const WHTR: Band[] = [
  { label: "Saudável", from: 0.4, to: 0.5 },
  { label: "Risco aumentado", from: 0.5, to: 0.6 },
  { label: "Risco alto", from: 0.6, to: null },
];
const WHTR_MAX_BMI = 35;

/**
 * Pollock 3 dobras. `peak`: soma (mm) em que a equação para de subir e passa a cair; dali em diante não vale.
 * Homem (peitoral, abdome, coxa), Jackson e Pollock 1978, eq. 5: https://www.topendsports.com/testing/density-jackson-pollock.htm
 * Mulher (tríceps, supra-ilíaca, coxa), 1980: mesma página e https://pubmed.ncbi.nlm.nih.gov/7402053/
 */
const JP3 = {
  M: { c: [1.10938, 0.0008267, 0.0000016, 0.0002574], ages: [18, 61], peak: 258 },
  F: { c: [1.0994921, 0.0009929, 0.0000023, 0.0001392], ages: [18, 55], peak: 215 },
} as const;

/* ------------------------------ contas ------------------------------ */

/** Anos completos no dia. Sem nascimento, ou nascimento depois do dia: null */
export function ageOn(birth: string | null, day: string): number | null {
  if (!birth || birth > day) return null;
  return Number(day.slice(0, 4)) - Number(birth.slice(0, 4)) - (day.slice(5) < birth.slice(5) ? 1 : 0);
}

/** kg / m². Uma divisão só, com inteiros: 56,32 kg e 1,60 m dão 22 exato, que é um corte */
export const bmi = (weightG: number, heightMm: number): number => (weightG * 1000) / heightMm ** 2;

const foldSum = (f: { a: number; b: number; c: number }) => (f.a + f.b + f.c) / 10;

/** Soma alta demais para a equação das dobras */
export const foldsTooHigh = (sex: Sex, folds: { a: number; b: number; c: number }): boolean => foldSum(folds) > JP3[sex].peak;

/** Aviso curto quando a idade está fora da que a equação das dobras foi validada */
export function foldsNote({ sex, age }: Who): string | null {
  if (!sex || age === null) return null;
  const [min, max] = JP3[sex].ages;
  return age < min || age > max ? `Fórmula das dobras validada de ${min} a ${max} anos.` : null;
}

/** O sexo diz quais pontos foram medidos: corrigido depois na ficha, as dobras antigas não servem na outra equação */
export const foldsStale = (fat: Measures["fat"], sex: Sex | null): boolean => fat?.method === "JP3" && !!fat.sex && sex !== null && fat.sex !== sex;

export function fatPct(a: Pick<Measures, "fat">, who: Who): number | null {
  if (!a.fat) return null;
  if (a.fat.method === "BIO") return a.fat.pct10 / 10;
  if (!who.sex || foldsStale(a.fat, who.sex) || who.age === null || foldsTooHigh(who.sex, a.fat.folds)) return null;
  const s = foldSum(a.fat.folds);
  const [k, s1, s2, i] = JP3[who.sex].c;
  const density = k - s1 * s + s2 * s * s - i * who.age;
  // Siri: https://jeffallan.github.io/Fitness-Tools/skills/body-composition-equations/
  const pct = 495 / density - 450;
  return pct > 0 ? pct : null;
}

const inBand = (bands: Band[], v: number): number | null => {
  const i = bands.findIndex((b) => (b.from === null || v >= b.from) && (b.to === null || v < b.to));
  return i < 0 ? null : i;
};

function readings(a: Measures, value: number, sex: Sex | null, age: number): Reading[] {
  const out: Reading[] = [];
  const elder = age >= ELDER;
  const bands = elder ? BMI_ELDER : BMI_ADULT;
  out.push({ key: "bmi", label: "IMC", value, unit: "", bands, band: elder && value === 22 ? 0 : inBand(bands, value), source: `${MS} (${elder ? "60 anos ou mais" : "20 a 59 anos"})` });
  if (a.waistMm === null) return out;
  const waist = a.waistMm / 10;
  if (sex) {
    out.push({ key: "waist", label: "Cintura", value: waist, unit: "cm", bands: WAIST[sex], band: inBand(WAIST[sex], waist), source: `${MS}, e OMS` });
    if (a.hipMm !== null) {
      const v = a.waistMm / a.hipMm;
      out.push({ key: "whr", label: "Cintura e quadril", value: v, unit: "", bands: WHR[sex], band: inBand(WHR[sex], v), source: "Organização Mundial da Saúde" });
    }
  }
  if (value < WHTR_MAX_BMI) {
    const v = a.waistMm / a.heightMm;
    out.push({ key: "whtr", label: "Cintura e altura", value: v, unit: "", bands: WHTR, band: inBand(WHTR, v), source: "NICE, diretriz NG246" });
  }
  return out;
}

const MEASURES = [["armMm", "Braço"], ["abdomenMm", "Abdome"], ["thighMm", "Coxa"], ["calfMm", "Panturrilha"]] as const;

export function assess(a: Measures, day: string, c: Person): AssessmentView {
  const age = ageOn(c.birth, day);
  const value = bmi(a.weightG, a.heightMm);
  const weightKg = a.weightG / 1000;
  // vale a do dia da avaliação; a da ficha é a de hoje
  const pregnant = a.pregnant ?? c.pregnant;
  // sem a idade não dá para saber se é menor de 20
  const adult = age !== null && age >= ADULT && !pregnant;
  // a equação das dobras não vale na gestação
  const fat = pregnant && a.fat?.method === "JP3" ? null : fatPct(a, { sex: c.sex, age });
  const fatKg = fat === null ? null : (weightKg * fat) / 100;
  const m2 = (a.heightMm / 1000) ** 2;
  return {
    day,
    age,
    weightKg,
    heightCm: a.heightMm / 10,
    bmi: value,
    fatPct: fat,
    fatMethod: fat === null ? null : a.fat!.method,
    fatKg,
    leanKg: fatKg === null ? null : weightKg - fatKg,
    waistCm: a.waistMm === null ? null : a.waistMm / 10,
    hipCm: a.hipMm === null ? null : a.hipMm / 10,
    measures: MEASURES.flatMap(([k, label]) => (a[k] === null ? [] : [{ label, cm: a[k] / 10 }])),
    readings: adult ? readings(a, value, c.sex, age) : [],
    // os cortes do IMC vezes a altura ao quadrado; no adulto o teto mostrado é 24,9
    healthyKg: adult ? (age >= ELDER ? [22 * m2, 27 * m2] : [18.5 * m2, 24.9 * m2]) : null,
  };
}
