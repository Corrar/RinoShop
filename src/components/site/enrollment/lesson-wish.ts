/** Escolha das aulas pelo aluno: grade de quando ele pode, preferências rápidas, textos e o que fica no rascunho. Puro, sem tela. */
import { addDays } from "@/lib/calendar-grid";
import type { LessonPlan, PlannedLesson } from "@/lib/lesson-plan";
import { countText, DAY_PARTS, parseAvailability, weekStart, type Availability, type LessonLimits } from "@/lib/lesson-rules";
import { isTimedSlot } from "@/lib/preferred-slot";

/** a semana da escola começa na segunda */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export const ALL_DAY = { start: DAY_PARTS[0].start, end: DAY_PARTS[2].end };

/* ------------------------------ grade: dia x manhã, tarde e noite ------------------------------ */

/** [dia da semana, período de DAY_PARTS] */
export type Cell = readonly [day: number, part: number];

/** "part": só um pedaço do período, pelo ajuste fino */
export function cellState(a: readonly Availability[], day: number, part: number): "on" | "part" | "off" {
  const p = DAY_PARTS[part];
  const mine = a.filter((x) => x.day === day && x.start < p.end && p.start < x.end);
  if (!mine.length) return "off";
  return mine.some((x) => x.start <= p.start && p.end <= x.end) ? "on" : "part";
}

const cut = (a: readonly Availability[], [day, part]: Cell): Availability[] => {
  const p = DAY_PARTS[part];
  return a.flatMap((x) => (x.day !== day || x.end <= p.start || p.end <= x.start ? [x] : [{ ...x, end: p.start }, { ...x, start: p.end }].filter((r) => r.start < r.end)));
};

/** Um quadrado, uma linha ou um dia: completa o que falta; já cheio, desliga tudo */
export function toggleCells(a: readonly Availability[], cells: readonly Cell[]): Availability[] {
  const full = cells.every(([d, p]) => cellState(a, d, p) === "on");
  const rest = cells.reduce(cut, [...a]);
  return parseAvailability(full ? rest : [...rest, ...cells.map(([day, p]) => ({ day, start: DAY_PARTS[p].start, end: DAY_PARTS[p].end }))]);
}

/** Ajuste fino de uma faixa (a da posição `i`); começo depois do fim não entra */
export function changeRange(a: readonly Availability[], i: number, to: Partial<Pick<Availability, "start" | "end">>): Availability[] {
  const next = { ...a[i], ...to };
  return next.start < next.end ? parseAvailability(a.map((x, n) => (n === i ? next : x))) : [...a];
}

/* ------------------------------ preferências rápidas ------------------------------ */

export type Quick = { days: number[]; parts: number[] };

/** Dias e períodos marcados viram faixas; nada marcado = qualquer hora serve */
export function quickAvailability({ days, parts }: Quick): Availability[] {
  if (!days.length && !parts.length) return [];
  return parseAvailability((days.length ? days : [...WEEK]).flatMap((day) => (parts.length ? parts.map((p) => ({ day, start: DAY_PARTS[p].start, end: DAY_PARTS[p].end })) : [{ day, ...ALL_DAY }])));
}

/* ------------------------------ limites da escola ------------------------------ */

type Limits = Pick<LessonLimits, "perWeek" | "perDay" | "restDays">;

/** O que pesa na escolha, em poucas palavras ("" = nada a dizer) */
export function limitsText(l: Limits, count: number): string {
  if (count <= 1) return "";
  const each = (n: number, per: string) => `${n > 1 ? "Até " : ""}${countText(n, "aula", "aulas")} por ${per}`;
  const main = l.perWeek ? each(l.perWeek, "semana") : l.perDay ? each(l.perDay, "dia") : "";
  const rest = l.restDays ? `com ${countText(l.restDays, "dia", "dias")} de descanso` : "";
  if (!main) return rest && rest.charAt(0).toUpperCase() + rest.slice(1);
  return rest ? `${main}, ${rest}` : main;
}

/** Botões de "quantas por semana" ([] = não há escolha) */
export function perWeekChoices(l: Limits, count: number): number[] {
  const max = Math.min(7, count, l.perWeek ?? 7);
  return max > 1 ? Array.from({ length: max }, (_, i) => i + 1) : [];
}

/** O motivo do que não coube, falando com o aluno */
export const planShort = (s: NonNullable<LessonPlan["short"]>): string => s.text.replace("o aluno pode", "você pode");

/* ------------------------------ as aulas na tela ------------------------------ */

/** As semanas, de segunda a domingo, da primeira à última data */
export function weekSpan(from: string, to: string): string[][] {
  const out: string[][] = [];
  for (let d = weekStart(from); d <= to; d = addDays(d, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return out;
}

/** "com Bia e Leo" ("" = a escola escolhe) */
export function whoText(lessons: readonly Pick<PlannedLesson, "professionalName">[]): string {
  const names = [...new Set(lessons.flatMap((l) => (l.professionalName ? [l.professionalName] : [])))];
  return names.length ? `com ${names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0]}` : "";
}

export const bySlot = (a: { slot: string }, b: { slot: string }) => a.slot.localeCompare(b.slot);

/* ------------------------------ rascunho ------------------------------ */

export type PlanDraft = {
  /** montar nos horários livres, ou dizer quando pode */
  mode: "plan" | "ask";
  classId: string | null;
  quick: Quick;
  grid: Availability[];
  perWeek: number | null;
  /** professor preferido (null = tanto faz) */
  pro: string | null;
  /** aulas trocadas à mão (null = vale a sugestão) */
  picked: PlannedLesson[] | null;
};
export const EMPTY_PLAN: PlanDraft = { mode: "plan", classId: null, quick: { days: [], parts: [] }, grid: [], perWeek: null, pro: null, picked: null };

const text = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length <= 40 ? v : null);
const ints = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v)].filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= max) : []);
const lesson = (v: unknown): PlannedLesson[] => {
  const l = v as Partial<PlannedLesson> | null;
  if (!l || typeof l !== "object" || typeof l.slot !== "string" || !isTimedSlot(l.slot) || typeof l.minutes !== "number") return [];
  return [{ slot: l.slot, minutes: l.minutes, professionalId: text(l.professionalId), professionalName: typeof l.professionalName === "string" ? l.professionalName : null }];
};

/** O que estava guardado na aba; o que não vale fica de fora */
export function parsePlanDraft(v: unknown): PlanDraft {
  if (!v || typeof v !== "object") return EMPTY_PLAN;
  const d = v as Record<keyof PlanDraft, unknown>;
  const quick = (d.quick && typeof d.quick === "object" ? d.quick : {}) as Partial<Quick>;
  const picked = Array.isArray(d.picked) ? d.picked.flatMap(lesson).sort(bySlot) : [];
  return {
    mode: d.mode === "ask" ? "ask" : "plan",
    classId: text(d.classId),
    quick: { days: ints(quick.days, 6), parts: ints(quick.parts, 2) },
    grid: parseAvailability(d.grid),
    perWeek: typeof d.perWeek === "number" && Number.isInteger(d.perWeek) && d.perWeek >= 1 && d.perWeek <= 7 ? d.perWeek : null,
    pro: text(d.pro),
    picked: picked.length ? picked : null,
  };
}
