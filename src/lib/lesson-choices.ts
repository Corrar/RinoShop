/**
 * Várias aulas de uma vez, por cima do montador: a sugestão das que faltam, a conferência das escolhidas (uma conta
 * com a outra) e as aulas de dentro da turma, que não ocupam agenda nem contam nos limites. Puro: o banco entra pelo
 * contexto (lesson-context.ts) e pelas datas da turma.
 */
import { BOOKING_GONE_MESSAGE, BOOKING_TAKEN_MESSAGE, fromMinutes, openIntervals, toMinutes } from "./booking";
import { addDays, diffDays, weekdayOf } from "./calendar-grid";
import { openTimes, planLessons, planText, resolveChoice, withChoices, type LessonChoice, type LessonPlan, type PlanInput, type PlannedLesson } from "./lesson-plan";
import { availabilityFits, lessonIssues, trialUntil, type LessonIssue, type LessonIssueCode } from "./lesson-rules";
import { dayLabel, shortDate } from "./lesson-text";
import { slotDay } from "./preferred-slot";

export type DayTimes = { day: string; label: string; times: string[] };
/** Uma aula que não passou direto: com algum `hard`, não dá; só avisos, a escola decide */
export type ChoiceProblem = { slot: string; professionalId: string | null; issues: LessonIssue[] };

export type ChoiceContext = Omit<PlanInput, "count"> & {
  /** experimental dentro da turma: as próximas aulas dela. null = aula individual */
  sessions: readonly string[] | null;
  /** aulas desta matrícula que contam para o prazo (só na turma: as individuais já vêm em `lessons`) */
  taken: readonly string[];
};

const at = (slot: string) => ({ day: slot.slice(0, 10), start: toMinutes(slot.slice(11)) });

/** Na turma valem o relógio, a antecedência, o prazo e os outros compromissos do aluno */
const CLASS_CODES = new Set<LessonIssueCode>(["past", "own", "lead"]);
function classIssues(c: ChoiceContext, slot: string, others: readonly string[]): LessonIssue[] {
  const out: LessonIssue[] = c.sessions!.includes(slot) ? [] : [{ code: "gone", hard: true, text: "Essa aula não está mais na turma." }];
  out.push(...lessonIssues({ ...at(slot), pro: null }, c).filter((i) => CLASS_CODES.has(i.code)));
  const days = [...others, slot].map((s) => s.slice(0, 10)).sort();
  const limit = c.pack?.trialDays;
  if (limit && others.length && diffDays(days[0], days[days.length - 1]) > limit) {
    const until = trialUntil(others.map((s) => ({ slot: s, status: "BOOKED" })), limit)!;
    out.push({ code: "deadline", hard: false, text: `O prazo destas aulas vai até ${until.slice(8, 10)}/${until.slice(5, 7)}.` });
  }
  return out;
}

/** Confere na ordem da data, cada uma somada às anteriores. `lessons` sai pronta para gravar */
export function checkChoices(c: ChoiceContext, choices: readonly LessonChoice[]): { lessons: PlannedLesson[]; problems: ChoiceProblem[] } {
  const names = new Map(c.pros.map((p) => [p.id, p.name]));
  const lessons: PlannedLesson[] = [];
  const problems: ChoiceProblem[] = [];
  for (const x of [...choices].sort((a, b) => a.slot.localeCompare(b.slot))) {
    const { pro, issues } = c.sessions ? { pro: null, issues: classIssues(c, x.slot, [...c.taken, ...lessons.map((l) => l.slot)]) } : solo(c, x, lessons);
    lessons.push({ slot: x.slot, minutes: c.minutes, professionalId: pro, professionalName: (pro && names.get(pro)) || null });
    if (issues.length) problems.push({ slot: x.slot, professionalId: pro, issues });
  }
  return { lessons, problems };
}
function solo(c: ChoiceContext, x: LessonChoice, before: readonly LessonChoice[]) {
  const { want, issues } = resolveChoice(withChoices(c, before), x);
  return { pro: want.pro, issues };
}

/** O que a tela mostra ao aluno no lugar do texto da escola */
const FOR_STUDENT: Partial<Record<LessonIssueCode, string>> = { past: BOOKING_GONE_MESSAGE, gone: BOOKING_GONE_MESSAGE, closed: BOOKING_GONE_MESSAGE, off: BOOKING_GONE_MESSAGE, taken: BOOKING_TAKEN_MESSAGE, own: "Você já tem aula nesse horário." };
/** Começa num dos horários que a agenda oferece? */
const onGrid = (c: ChoiceContext, slot: string) => {
  const { day, start } = at(slot);
  return openIntervals(c.openingHours, weekdayOf(day)).some(([a, b]) => a <= start && start + c.minutes <= b && (start - a) % c.step === 0);
};
/** Para o aluno qualquer motivo recusa. O primeiro, como texto (null = pode marcar) */
export function studentProblem(c: ChoiceContext, r: ReturnType<typeof checkChoices>): string | null {
  const off = c.sessions ? undefined : r.lessons.find((l) => !onGrid(c, l.slot));
  const p = r.problems[0];
  const text = off ? BOOKING_GONE_MESSAGE : p ? (FOR_STUDENT[p.issues[0].code] ?? p.issues[0].text) : null;
  if (!text || r.lessons.length < 2) return text;
  const slot = (off ?? p).slot;
  return `${shortDate(slot.slice(0, 10))}, ${slot.slice(11)}: ${text}`;
}

/** no pacote é o normal: ele se repete todo mês, e não há um total para caber */
const PACK_NORMAL = new Set<string>(["month", "ahead", "perWeek", "perDay", "rest", "deadline"]);

/** A sugestão das que faltam além de `keep` (`count` conta com elas) e onde cabe mais uma */
export function planFor(c: ChoiceContext, count: number, keep: readonly LessonChoice[]): { plan: LessonPlan; days: DayTimes[] } {
  const missing = Math.max(0, count - keep.length);
  if (c.sessions) return classPlan(c, missing, keep.map((k) => k.slot));
  const plan = planLessons({ ...withChoices(c, keep), count: missing });
  const quiet = !c.trial && plan.lessons.length > 0 && plan.short && PACK_NORMAL.has(plan.short.code);
  return { plan: quiet ? { ...plan, short: null } : plan, days: openTimes(c, keep) };
}

function classPlan(c: ChoiceContext, count: number, keep: readonly string[]): { plan: LessonPlan; days: DayTimes[] } {
  const others = [...c.taken, ...keep];
  const avoid = new Set([...keep, ...(c.avoid ?? [])]);
  const free = c.sessions!.filter((s) => !avoid.has(s) && availabilityFits(c.availability ?? [], at(s).day, at(s).start, c.minutes) && !classIssues(c, s, others).length);
  // o prazo conta da primeira: sem nenhuma marcada, é a primeira daqui
  const first = [...others, ...free].map((s) => s.slice(0, 10)).sort()[0];
  const until = c.pack?.trialDays && first ? addDays(first, c.pack.trialDays) : null;
  const inTime = free.filter((s) => !until || s.slice(0, 10) <= until);
  const slots = inTime.slice(0, count);
  const missing = count - slots.length;
  const fit = slots.length === 1 ? "Só cabe 1" : `Só cabem ${slots.length}`;
  const today = slotDay(c.now, 0, c.tz);
  return {
    plan: {
      lessons: slots.map((slot) => ({ slot, minutes: c.minutes, professionalId: null, professionalName: null })),
      text: planText(slots.map((slot) => ({ slot }))),
      skipped: [],
      short: !missing
        ? null
        : !free.length
          ? { missing, code: "none", text: "Esta turma não tem aula nos próximos dias." }
          : until && inTime.length < free.length
            ? { missing, code: "deadline", text: `${fit} das ${count} no prazo de ${c.pack!.trialDays} dias.` }
            : { missing, code: "ahead", text: `${fit} das ${count} nos próximos ${c.limits.daysAhead} dias.` },
    },
    days: free.map((s) => ({ day: s.slice(0, 10), label: dayLabel(s.slice(0, 10), today), times: [fromMinutes(at(s).start)] })),
  };
}
