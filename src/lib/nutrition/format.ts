import type { AssessmentView, Reading } from "./calc";

/** Números da avaliação como aparecem na tela e no papel. Puro. */
export const num = (n: number, casas: number): string => n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const kg = (n: number): string => `${num(n, 1)} kg`;
/** 165 cm, 80,5 cm */
export const cm = (n: number): string => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} cm`;
export const pct = (n: number): string => `${num(n, 1)}%`;

/** "2026-12-30" vira 30/12/2026 */
export const dayText = (day: string): string => day.split("-").reverse().join("/");

/** O número como ele aparece escrito, com o mesmo arredondamento */
const shown = (n: number, casas: number) => Number(num(n, casas).replaceAll(".", "").replace(",", "."));

const withUnit = (text: string, unit: string) => (unit === "" || unit === "%" ? text + unit : `${text} ${unit}`);

/** Diferença entre os dois números já arredondados: a conta bate com o que está escrito. Sem anterior: null */
export function delta(now: number, before: number | null | undefined, unit: string, casas = 1): string | null {
  if (before == null) return null;
  const d = Math.round((shown(now, casas) - shown(before, casas)) * 10 ** casas);
  return d === 0 ? "igual" : withUnit(`${d > 0 ? "+" : "-"}${num(Math.abs(d) / 10 ** casas, casas)}`, unit);
}

const CASAS: Record<Reading["key"], number> = { bmi: 1, waist: 1, whr: 2, whtr: 2 };

/** Valor da leitura. Quando arredondar cruzaria um corte (24,96 viraria 25,0), ganha casas até não cruzar */
export function readingText({ key, value, unit, bands }: Reading): string {
  const edges = bands.flatMap((b) => [b.from, b.to]).filter((e) => e !== null);
  let casas = CASAS[key];
  const crosses = () => {
    const text = shown(value, casas);
    return edges.some((e) => (value < e && text >= e) || (value > e && text <= e));
  };
  while (casas < 6 && crosses()) casas++;
  return withUnit(num(value, casas), unit);
}

/** O IMC em todo lugar: ficha, histórico, relatório e arquivo. Com faixa, tem as casas da leitura; sem faixa, uma */
type WithBmi = Pick<AssessmentView, "bmi" | "readings">;
export function bmiText(v: WithBmi): string {
  const r = v.readings.find((x) => x.key === "bmi");
  return r ? readingText(r) : num(v.bmi, CASAS.bmi);
}
/** Diferença com as casas que estão escritas: 25,02 para 24,96 não é "igual" */
export function bmiChange(now: WithBmi, before: WithBmi | undefined): string | null {
  if (!before) return null;
  const casas = Math.max(...[now, before].map((v) => bmiText(v).split(",")[1].length));
  return delta(now.bmi, before.bmi, "", casas);
}

/** O que a pessoa digitou, com vírgula ou ponto. Não é um número: null */
export function readDecimal(text: string): number | null {
  const t = text.trim().replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}
