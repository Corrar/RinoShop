import { courseFees, courseMonthly } from "@/components/site/store/course-text";
import { chargeName, chargeOptions, type ChargeMode, type ChargeOption, type ChargeTrade } from "@/lib/charge-mode";
import { LESSON_MINUTES, MAX_LESSONS_MONTH, MAX_MONTHS, parseCourse, type Course } from "@/lib/course";
import { MAX_MONEY_CENTS, centsToInput, parseMoney } from "@/lib/format";
import { monthlyOption } from "@/lib/monthly";
import { durationText } from "@/lib/service-questions";
import { NO_MONTH_WAYS, type MonthWays } from "@/lib/trade-fill";
import type { PackId } from "@/lib/trade-packs";
import { typedMoneyError } from "@/lib/typed-money";
import { PRICE, chargeWire, emptyCharge, isGoods, type ChargeWire } from "./form";
import { HELP, SERVICE_HELP, type HelpAnswer, type HelpStep } from "./help";

/* ==========================================================================
   "Por mês (curso)" em "Como você cobra?". Curso não é um jeito de preço do
   banco (ChargeMode): é um produto de preço fixo, o valor por mês, com
   `course` ao lado. Por isso a parte dele mora aqui, separada das outras: ir
   para o curso e voltar não toca no que já foi digitado. Regras puras.
   ========================================================================== */

/** O que a loja escolhe na tela: um jeito de cobrar, o por mês (./monthly) ou o curso */
export type Way = ChargeMode | "monthly" | "course";

export type CourseForm = {
  /** é curso agora; desligado, o que foi digitado continua guardado */
  on: boolean;
  format: Course["format"];
  /** valor por mês, como digitado */
  price: string;
  enrollFee: string;
  material: string;
  months: string;
  lessonMin: number;
  lessonsMonth: string;
} & CourseTrial;
/** experimentais e quem marca: vão para o curso como estão */
type CourseTrial = Pick<Course, "trial" | "trialLessons" | "trialDays" | "trialMissCounts" | "trialInClass" | "whoBooks">;
const trialOf = ({ trial, trialLessons, trialDays, trialMissCounts, trialInClass, whoBooks }: CourseTrial): CourseTrial => ({ trial, trialLessons, trialDays, trialMissCounts, trialInClass, whoBooks });

/** Nome do campo na tela = chave do erro (o valor por mês é o campo do preço) */
export const COURSE_FIELD = { enrollFee: "course:matricula", material: "course:material", lessonsMonth: "course:aulas" } as const;

/** o mesmo teto de parseCourse, que apaga o valor maior sem avisar: aqui a tela diz antes */
const FEE_MAX = 10_000_00;

/** 4 aulas por mês é uma por semana, o pacote mais comum */
export const emptyCourse = (): CourseForm => ({ on: false, format: "CLASS", price: "", enrollFee: "", material: "", months: "", lessonMin: 60, lessonsMonth: "4", trial: false, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL" });

export function readCourse(p: { price: number | null; course?: unknown }): CourseForm {
  const c = parseCourse(p.course);
  const blank = emptyCourse();
  if (!c) return blank;
  return {
    on: true,
    format: c.format,
    price: centsToInput(p.price),
    enrollFee: centsToInput(c.enrollFee),
    material: centsToInput(c.material),
    months: c.months ? String(c.months) : "",
    ...trialOf(c),
    lessonMin: c.lessonMin,
    lessonsMonth: c.lessonsMonth ? String(c.lessonsMonth) : blank.lessonsMonth,
  };
}

/** Só os números do que foi digitado, até o limite (vazio = não disse) */
export function wholeNumber(text: string, max: number): string {
  const n = Number(text.replace(/\D/g, ""));
  return n > 0 ? String(Math.min(n, max)) : "";
}

export type ResolvedCourse = { ok: true; price: number; course: Course } | { ok: false; errors: Record<string, string> };

export function resolveCourse(f: CourseForm): ResolvedCourse {
  const errors: Record<string, string> = {};
  const price = f.price.trim() ? parseMoney(f.price) : Number.NaN;
  const wrong = typedMoneyError(f.price, MAX_MONEY_CENTS);
  if (!f.price.trim()) errors[PRICE] = "Coloque o valor por mês.";
  else if (wrong) errors[PRICE] = wrong;
  else if (price === 0) errors[PRICE] = "O valor por mês precisa ser maior que zero.";
  const fee = (key: "enrollFee" | "material"): number | null => {
    const problem = typedMoneyError(f[key], FEE_MAX);
    if (problem) errors[COURSE_FIELD[key]] = problem;
    return (!problem && f[key].trim() && parseMoney(f[key])) || null;
  };
  const enrollFee = fee("enrollFee");
  const material = fee("material");
  const flex = f.format === "FLEX";
  const lessons = Number(wholeNumber(f.lessonsMonth, MAX_LESSONS_MONTH));
  if (flex && !lessons) errors[COURSE_FIELD.lessonsMonth] = "Diga quantas aulas o aluno tem por mês.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    price,
    course: { format: f.format, enrollFee, material, months: Number(wholeNumber(f.months, MAX_MONTHS)) || null, ...trialOf(f), trialInClass: !flex && f.trialInClass, lessonMin: f.lessonMin, lessonsMonth: flex ? lessons : null },
  };
}

/** O que vai no campo "charge": preço fixo com o valor por mês, para o servidor conferir como sempre */
export const courseCharge = (f: CourseForm, trade: ChargeTrade): ChargeWire => {
  const blank = emptyCharge(trade, "fixed");
  return chargeWire({ ...blank, fixed: { ...blank.fixed, price: f.price } }, trade);
};

/* ------------------------------ prévia ------------------------------ */

/** "1h30", sem o "≈" do serviço: a aula tem hora certa */
export const lessonText = (min: number) => durationText(min).replace("≈ ", "");
export const LESSON_CHOICES = LESSON_MINUTES.map((value) => ({ value, text: lessonText(value) }));

export type CourseView = { /** "R$ 250/mês" (null = ainda sem valor) */ price: string | null; /** "Matrícula R$ 50 · Material R$ 180" */ fees: string; about: string; /** quantas experimentais (0 = não tem) */ trial: number };

/** Como o cliente vê, com o que já foi digitado: o que falta fica de fora */
export function coursePreview(f: CourseForm): CourseView {
  const value = (text: string, max: number) => (typedMoneyError(text, max) || !text.trim() ? 0 : parseMoney(text));
  const [price, enrollFee, material] = [value(f.price, MAX_MONEY_CENTS), value(f.enrollFee, FEE_MAX), value(f.material, FEE_MAX)];
  const lessons = Number(wholeNumber(f.lessonsMonth, MAX_LESSONS_MONTH));
  const months = Number(wholeNumber(f.months, MAX_MONTHS));
  return {
    price: price ? courseMonthly(price) : null,
    fees: courseFees({ enrollFee: enrollFee || null, material: material || null }),
    about: [
      f.format === "FLEX" && lessons > 0 && `${lessons} ${lessons === 1 ? "aula" : "aulas"} por mês, de ${lessonText(f.lessonMin)}`,
      months > 0 && `${months} ${months === 1 ? "mês" : "meses"}`,
    ]
      .filter(Boolean)
      .join(" · "),
    trial: f.trial ? f.trialLessons : 0,
  };
}

/* ------------------------------ a escolha ------------------------------ */

export type WayOption = Omit<ChargeOption, "mode"> & { mode: Way };

const COURSE_OPTION: WayOption = { mode: "course", name: "Por mês (curso)", examples: "Idiomas, música, dança, reforço", sample: courseMonthly(25_000) };

export const wayName = (way: Way, trade: ChargeTrade) => (way === "course" ? COURSE_OPTION.name : way === "monthly" ? "Por mês" : chargeName(way, trade));

/** Os jeitos do ramo; serviço ganha o "Por mês" (com o nome e os exemplos da profissão) e quem ensina, o curso */
export function wayOptions(trade: ChargeTrade, ways: MonthWays = NO_MONTH_WAYS, pack?: PackId | null): WayOption[] {
  const list: WayOption[] = chargeOptions(trade);
  // o item já é por mês numa profissão que só tem curso: fica com os exemplos gerais
  const monthly: WayOption[] = ways.monthly ? [{ mode: "monthly", ...(monthlyOption(pack) ?? monthlyOption(null)!) }] : [];
  const mine = [...monthly, ...(ways.course ? [COURSE_OPTION] : [])];
  // logo depois do preço fixo: no celular só cabem dois ou três na tela. Loja de produto que ainda tem um, no fim
  return isGoods(trade) ? [...list, ...mine] : [list[0], ...mine, ...list.slice(1)];
}

/** As perguntas da ajuda; em serviço, a do tempo também leva ao por mês */
export function helpSteps(trade: ChargeTrade, ways: MonthWays = NO_MONTH_WAYS): readonly HelpStep[] {
  if (isGoods(trade)) return HELP;
  const month: HelpAnswer[] = [
    ...(ways.monthly ? [{ label: "Cobro por mês", text: "Um preço para 1, 3, 6 ou 12 meses", go: "monthly" as const }] : []),
    ...(ways.course ? [{ label: ways.monthly ? "Curso ou aula" : "Cobro por mês", text: "Curso ou aula com mensalidade", go: "course" as const }] : []),
  ];
  return SERVICE_HELP.map((s, i) => (i === 1 ? { ...s, answers: [...s.answers.slice(0, 1), ...month, ...s.answers.slice(1)] } : s));
}
