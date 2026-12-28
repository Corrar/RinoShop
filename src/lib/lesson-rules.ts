/**
 * Regras das aulas marcadas da escola (Store.lessonRules): limites do dono, chaves do piloto automático, quando o
 * aluno pode e a conferência de UMA aula contra as outras. Puro: tela, servidor e testes usam a mesma conta. Montar
 * várias aulas é com lesson-plan.ts; o que vem do banco, com lesson-context.ts.
 * Dias em "AAAA-MM-DD" e horas em minutos, no relógio da loja. A semana começa na segunda.
 */
import { BOOKING_LEAD_MINUTES, fromMinutes, openIntervals, type Busy, type Professional } from "./booking";
import { addDays, diffDays, weekdayOf } from "./calendar-grid";
import type { Course } from "./course";
import { minutesNow, slotDay } from "./preferred-slot";
import type { StoreZone } from "./store-zone";

/* ------------------------------ regras da escola ------------------------------ */

export const HOLD_HOURS = [24, 48, 72] as const;
export type LessonPilot = {
  /** lembrete de aula para o aluno, na véspera e 2 h antes */
  remind: boolean;
  /** aula de ontem sem falta marcada vira dada */
  autoDone: boolean;
  /** abriu vaga: guarda para o primeiro da espera, por `holdHours` */
  queue: boolean;
  holdHours: (typeof HOLD_HOURS)[number];
  /** convite para a matrícula depois da última experimental */
  invite: boolean;
};
/** null = sem limite. Valem para experimental e pacote; aula de turma não conta */
export type LessonLimits = {
  /** do mesmo aluno, de segunda a domingo */
  perWeek: number | null;
  perDay: number | null;
  /** dias livres entre os dias de aula do aluno */
  restDays: number;
  /** minutos livres entre uma aula e outra do professor */
  gapMin: number;
  /** aulas por dia de cada professor (sem professores: da escola) */
  proPerDay: number | null;
  /** experimentais por semana na escola toda */
  trialsPerWeek: number | null;
  /** antecedência para marcar, em horas */
  leadHours: number;
  /** até quantos dias à frente */
  daysAhead: number;
};
export type LessonRules = LessonLimits & { pilot: LessonPilot };

export const DEFAULT_RULES: LessonRules = {
  perWeek: 2,
  perDay: 1,
  restDays: 0,
  gapMin: 0,
  proPerDay: null,
  trialsPerWeek: null,
  leadHours: 12,
  daysAhead: 30,
  pilot: { remind: true, autoDone: true, queue: true, holdHours: 48, invite: true },
};

/** Faixa de cada limite, para os botões da tela e para o servidor. `off`: aceita "sem limite" */
export const LIMIT_RANGE: { readonly [K in keyof LessonLimits]: { min: number; max: number; off: boolean; label: string } } = {
  perWeek: { min: 1, max: 14, off: true, label: "Aulas por semana" },
  perDay: { min: 1, max: 4, off: true, label: "Aulas por dia" },
  restDays: { min: 0, max: 6, off: false, label: "Dias de descanso" },
  gapMin: { min: 0, max: 60, off: false, label: "Intervalo entre aulas" },
  proPerDay: { min: 1, max: 20, off: true, label: "Aulas por dia do professor" },
  trialsPerWeek: { min: 1, max: 200, off: true, label: "Experimentais por semana" },
  leadHours: { min: 0, max: 168, off: false, label: "Antecedência" },
  daysAhead: { min: 7, max: 90, off: false, label: "Dias à frente" },
};
/** nem a escola marca além disto */
export const MAX_DAYS_AHEAD = LIMIT_RANGE.daysAhead.max;
const LIMIT_KEYS = Object.keys(LIMIT_RANGE) as (keyof LessonLimits)[];

const record = (v: unknown): Record<string, unknown> | null => {
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
};
const limitOk = (key: keyof LessonLimits, v: unknown): boolean => {
  const { min, max, off } = LIMIT_RANGE[key];
  return v === null ? off : typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
};

/** Lê o que está no banco: o que falta ou não vale volta ao padrão */
export function parseLessonRules(v: unknown): LessonRules {
  const o = record(v) ?? {};
  const p = record(o.pilot) ?? {};
  const d = DEFAULT_RULES;
  const flag = (key: "remind" | "autoDone" | "queue" | "invite") => (typeof p[key] === "boolean" ? (p[key] as boolean) : d.pilot[key]);
  const limits = Object.fromEntries(LIMIT_KEYS.map((k) => [k, limitOk(k, o[k]) ? o[k] : d[k]])) as unknown as LessonLimits;
  return {
    ...limits,
    pilot: {
      remind: flag("remind"),
      autoDone: flag("autoDone"),
      queue: flag("queue"),
      holdHours: (HOLD_HOURS as readonly unknown[]).includes(p.holdHours) ? (p.holdHours as LessonPilot["holdHours"]) : d.pilot.holdHours,
      invite: flag("invite"),
    },
  };
}

/** Antes de salvar: número fora da faixa é dito, em vez de voltar ao padrão calado (null = pode) */
export function lessonRulesError(v: unknown): string | null {
  const o = record(v);
  if (!o) return "Não deu para ler as regras. Atualize a página.";
  const wrong = LIMIT_KEYS.find((k) => o[k] !== undefined && !limitOk(k, o[k]));
  return wrong ? `${LIMIT_RANGE[wrong].label}: use de ${LIMIT_RANGE[wrong].min} a ${LIMIT_RANGE[wrong].max}.` : null;
}

export const countText = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lessonsText = (n: number) => countText(n, "aula", "aulas");
const leadText = (hours: number) => (hours >= 48 && hours % 24 === 0 ? `${hours / 24} dias` : `${hours} h`);

/** A frase que resume os limites para o dono */
export function rulesSummary(r: LessonLimits): string {
  const student: string[] = [];
  if (r.perWeek) student.push(`${r.perWeek > 1 ? "até " : ""}${lessonsText(r.perWeek)} por semana`);
  if (r.perDay && r.perWeek !== 1) student.push(r.perWeek ? `${r.perDay} por dia` : `até ${lessonsText(r.perDay)} por dia`);
  if (r.restDays) student.push(`${countText(r.restDays, "dia", "dias")} de descanso entre as aulas`);
  const pro: string[] = [];
  if (r.proPerDay) pro.push(`até ${lessonsText(r.proPerDay)} por dia`);
  if (r.gapMin) pro.push(`${r.gapMin} min ${r.proPerDay ? "entre elas" : "entre as aulas"}`);
  return [
    student.length ? `Cada aluno: ${student.join(", ")}.` : "Sem limite de aulas por aluno.",
    pro.length ? `Professor: ${pro.join(", ")}.` : "",
    r.trialsPerWeek ? `Experimentais: até ${r.trialsPerWeek} por semana na escola.` : "",
    `Marca ${r.leadHours ? `com ${leadText(r.leadHours)} de antecedência, ` : ""}até ${r.daysAhead} dias à frente.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** O pacote vendido precisa caber no mês: 12 aulas por mês pedem 3 por semana, mesmo com o limite em 2 */
export function packLimits<T extends LessonLimits>(r: T, lessonsMonth: number): T {
  const week = Math.ceil(lessonsMonth / 4);
  const day = Math.ceil(week / 7);
  return { ...r, perWeek: r.perWeek && Math.max(r.perWeek, week), perDay: r.perDay && Math.max(r.perDay, day), restDays: Math.min(r.restDays, Math.max(0, Math.floor(7 / week) - 1)) };
}

/** Quantas aulas cabem no prazo que conta da primeira, começando no melhor dia de semana: sábado e domingo renderiam uma semana a mais, mas quase ninguém começa neles */
function bestInDays(days: number, r: Pick<LessonLimits, "perWeek" | "perDay" | "restDays">): number {
  let best = 0;
  for (let first = 0; first < 5; first++) {
    let total = 0;
    let week = 0;
    for (let i = 0; i <= days; i++) {
      if ((first + i) % 7 === 0) week = 0;
      if (i % (r.restDays + 1)) continue;
      const today = Math.min(r.perDay ?? 99, (r.perWeek ?? 99) - week);
      total += today;
      week += today;
    }
    best = Math.max(best, total);
  }
  return best;
}

/** Aviso para o dono quando as aulas grátis nunca caberiam no prazo com os limites dele (null = cabem) */
export function trialFitWarning(c: Pick<Course, "trialLessons" | "trialDays">, r: LessonLimits): string | null {
  if (!c.trialDays) return null;
  const fits = bestInDays(c.trialDays, r);
  if (fits >= c.trialLessons) return null;
  const why = r.perWeek && bestInDays(c.trialDays, { ...r, perWeek: null }) > fits ? `até ${lessonsText(r.perWeek)} por semana` : r.restDays ? `${countText(r.restDays, "dia", "dias")} de descanso` : `até ${lessonsText(r.perDay ?? 1)} por dia`;
  return `Com ${why}, só ${fits === 1 ? "cabe 1" : `cabem ${fits}`} das ${c.trialLessons} em ${c.trialDays} dias.`;
}

/* ------------------------------ quando o aluno pode ------------------------------ */

/** Faixa em que o aluno pode: dia da semana (0 = domingo) e minutos do dia */
export type Availability = { day: number; start: number; end: number };
export const MAX_AVAILABILITY = 21;
/** a grade da tela: manhã, tarde e noite */
export const DAY_PARTS = [
  { id: "MORNING", label: "Manhã", text: "de manhã", start: 360, end: 720 },
  { id: "AFTERNOON", label: "Tarde", text: "à tarde", start: 720, end: 1080 },
  { id: "EVENING", label: "Noite", text: "à noite", start: 1080, end: 1380 },
] as const;

const mondayFirst = (day: number) => (day + 6) % 7;

/** Lê, junta as faixas que se encostam e ordena pela segunda. O que não vale fica de fora */
export function parseAvailability(v: unknown): Availability[] {
  if (!Array.isArray(v)) return [];
  const minute = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1440;
  const good = v
    .slice(0, 200)
    .filter((a): a is Availability => Boolean(a) && Number.isInteger(a.day) && a.day >= 0 && a.day <= 6 && minute(a.start) && minute(a.end) && a.start < a.end)
    .sort((a, b) => mondayFirst(a.day) - mondayFirst(b.day) || a.start - b.start || a.end - b.end);
  const out: Availability[] = [];
  for (const { day, start, end } of good) {
    const last = out[out.length - 1];
    if (last?.day === day && start <= last.end) last.end = Math.max(last.end, end);
    else out.push({ day, start, end });
  }
  return out.slice(0, MAX_AVAILABILITY);
}

/** A aula inteira cabe numa das faixas? Sem nenhuma faixa, qualquer hora serve */
export function availabilityFits(a: readonly Availability[], day: string, start: number, minutes: number): boolean {
  if (!a.length) return true;
  const wd = weekdayOf(day);
  return a.some((x) => x.day === wd && x.start <= start && start + minutes <= x.end);
}

const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const join = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}` : (list[0] ?? ""));

/** "Seg, qua e sex", "Seg a sex" */
export function daysText(days: readonly number[]): string {
  const d = [...new Set(days)].sort((a, b) => mondayFirst(a) - mondayFirst(b));
  const row = d.length >= 3 && mondayFirst(d[d.length - 1]) - mondayFirst(d[0]) === d.length - 1;
  return row ? `${SHORT[d[0]]} a ${SHORT[d[d.length - 1]].toLowerCase()}` : join(d.map((x, i) => (i ? SHORT[x].toLowerCase() : SHORT[x])));
}

function rangeText(r: { start: number; end: number }): string {
  if (r.start <= DAY_PARTS[0].start && r.end >= DAY_PARTS[2].end) return "o dia todo";
  const inside = DAY_PARTS.filter((p) => p.start >= r.start && p.end <= r.end);
  if (inside.length && inside[0].start === r.start && inside[inside.length - 1].end === r.end) return join(inside.map((p) => p.text));
  return `das ${fromMinutes(r.start)} às ${fromMinutes(r.end)}`;
}

/** "Seg e qua à noite · Sáb de manhã". Depois de `max` grupos vira "+2" */
export function availabilityText(a: readonly Availability[], max = 4): string {
  if (!a.length) return "Qualquer dia e horário";
  const byDay = new Map<number, string[]>();
  for (const r of a) byDay.set(r.day, [...(byDay.get(r.day) ?? []), rangeText(r)]);
  const groups = new Map<string, number[]>();
  for (const [day, texts] of byDay) groups.set(join(texts), [...(groups.get(join(texts)) ?? []), day]);
  const parts = [...groups].map(([text, days]) => `${daysText(days)} ${text}`);
  return [...parts.slice(0, max), ...(parts.length > max ? [`+${parts.length - max}`] : [])].join(" · ");
}

/* ------------------------------ uma aula contra as outras ------------------------------ */

/** Aula individual já marcada (a de turma vai em `own` ou `busy`: não conta nos limites) */
export type LessonAt = {
  id: string;
  enrollmentId: string;
  day: string;
  start: number;
  end: number;
  /** de quem é, pelo cadastro de agora (busyPros); null = ocupa todos */
  pros: (string | null)[];
  trial: boolean;
  /** do mesmo aluno (em qualquer curso da escola) */
  mine: boolean;
};

/** Tudo que decide se uma aula cabe. Do banco, vem pronto de lesson-context.ts */
export type LessonContext = {
  now: Date;
  tz: StoreZone;
  openingHours: string | null | undefined;
  pros: Professional[];
  /** já ajustados ao pacote (packLimits) */
  limits: LessonLimits;
  /** a agenda inteira: atendimentos, bloqueios, fixos, turmas e aulas */
  busy: Busy[];
  /** outros compromissos do aluno na escola (a turma dele) */
  own: Pick<Busy, "day" | "start" | "end">[];
  lessons: LessonAt[];
  /** duração de cada aula */
  minutes: number;
  /** a aula é experimental */
  trial: boolean;
  /** a matrícula destas aulas: prazo desde a primeira aula e aulas por mês (null = ainda não existe e não tem prazo) */
  pack: { /** "" = matrícula nova */ id: string; trialDays: number | null; perMonth: number | null } | null;
};
export type LessonWant = { day: string; start: number; /** null = escola sem professores */ pro: string | null };

export type LessonIssueCode = "past" | "taken" | "own" | "gone" | "lead" | "ahead" | "closed" | "off" | "perDay" | "perWeek" | "rest" | "gap" | "proPerDay" | "trialsPerWeek" | "deadline" | "month";
export type LessonIssue = {
  code: LessonIssueCode;
  /** não passa nem com a escola confirmando à mão. Os outros são aviso para ela e proibição para o aluno */
  hard: boolean;
  text: string;
};

/** A segunda-feira da semana do dia */
export const weekStart = (day: string) => addDays(day, -mondayFirst(weekdayOf(day)));

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ON_DAY = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const meets = (a: { day: string; start: number; end: number }, b: { day: string; start: number; end: number }) => a.day === b.day && a.start < b.end && b.start < a.end;

/** minutos desde a meia-noite de hoje, na loja (sem horário de verão, todo dia tem 1440) */
const fromToday = (today: string, day: string, start: number) => diffDays(today, day) * 1440 + start;

/** O dia e a hora da loja. Montar as aulas pergunta milhares de vezes pelo mesmo instante, e o Intl é lento */
let clock: { at: number; tz: StoreZone; today: string; minute: number } | null = null;
function storeClock(now: Date, tz: StoreZone) {
  if (clock?.at !== now.getTime() || clock.tz !== tz) clock = { at: now.getTime(), tz, today: slotDay(now, 0, tz), minute: minutesNow(now, tz) };
  return clock;
}

/** Todos os motivos para esta aula não caber, do mais grave ao mais leve (vazio = cabe) */
export function lessonIssues(want: LessonWant, c: LessonContext): LessonIssue[] {
  const { limits: r, lessons } = c;
  const out: LessonIssue[] = [];
  const add = (code: LessonIssueCode, text: string, hard = false) => out.push({ code, hard, text });
  const w = { ...want, end: want.start + c.minutes };
  const { today, minute } = storeClock(c.now, c.tz);
  const wait = fromToday(today, w.day, w.start) - minute;
  const pro = c.pros.find((p) => p.id === w.pro);
  const who = pro?.name ?? "";
  const same = (id: string | null) => id === null || w.pro === null || id === w.pro;

  if (wait < 0) add("past", "Esse horário já passou.", true);
  if (w.pro !== null && !pro) add("gone", "Esse professor não está mais na agenda.", true);
  if (c.busy.some((b) => same(b.pro) && meets(b, w))) add("taken", who ? `${who} já tem compromisso nesse horário.` : "Esse horário já está ocupado.", true);
  const mine = lessons.filter((l) => l.mine);
  if (c.own.some((b) => meets(b, w)) || mine.some((l) => meets(l, w))) add("own", "O aluno já tem aula nesse horário.", true);

  if (wait >= 0 && wait < Math.max(r.leadHours * 60, BOOKING_LEAD_MINUTES)) add("lead", r.leadHours ? `Marque com pelo menos ${leadText(r.leadHours)} de antecedência.` : "Esse horário está muito em cima.");
  const ahead = diffDays(today, w.day);
  // além do maior limite que existe é data errada, e a agenda nem é aberta até lá (lesson-context.ts)
  if (ahead > MAX_DAYS_AHEAD) add("ahead", `Dá para marcar até ${MAX_DAYS_AHEAD} dias à frente.`, true);
  else if (ahead > r.daysAhead) add("ahead", `Dá para marcar até ${r.daysAhead} dias à frente.`);
  if (!openIntervals(c.openingHours, weekdayOf(w.day)).some(([a, b]) => a <= w.start && w.end <= b)) add("closed", "Fora do horário de funcionamento.");
  if (pro && !pro.days.includes(weekdayOf(w.day))) add("off", `${who} não atende ${ON_DAY[weekdayOf(w.day)]}.`);

  if (r.perDay !== null && mine.filter((l) => l.day === w.day).length >= r.perDay) add("perDay", `Passa do limite de ${lessonsText(r.perDay)} por dia.`);
  const week = weekStart(w.day);
  if (r.perWeek !== null && mine.filter((l) => weekStart(l.day) === week).length >= r.perWeek) add("perWeek", `Passa do limite de ${lessonsText(r.perWeek)} por semana.`);
  if (r.restDays && mine.some((l) => l.day !== w.day && Math.abs(diffDays(l.day, w.day)) <= r.restDays)) add("rest", `Precisa de ${countText(r.restDays, "dia", "dias")} de descanso entre as aulas.`);

  const his = lessons.filter((l) => l.day === w.day && l.pros.some(same));
  if (r.gapMin && his.some((l) => !meets(l, w) && l.start < w.end + r.gapMin && w.start < l.end + r.gapMin)) add("gap", `Precisa de ${r.gapMin} min livres entre uma aula e outra.`);
  if (r.proPerDay !== null && his.length >= r.proPerDay) add("proPerDay", `${who ? `${who} já tem` : his.length === 1 ? "Já tem" : "Já são"} ${lessonsText(his.length)} nesse dia.`);
  if (c.trial && r.trialsPerWeek !== null && lessons.filter((l) => l.trial && weekStart(l.day) === week).length >= r.trialsPerWeek) add("trialsPerWeek", "As aulas experimentais dessa semana já acabaram na escola.");

  const pack = c.pack;
  if (pack) {
    const days = lessons.filter((l) => l.enrollmentId === pack.id).map((l) => l.day);
    if (pack.trialDays !== null && days.length) {
      const last = days.reduce((a, b) => (a > b ? a : b), w.day);
      const first = days.reduce((a, b) => (a < b ? a : b), w.day);
      if (diffDays(first, last) > pack.trialDays) add("deadline", `O prazo destas aulas vai até ${ddmm(addDays(days.reduce((a, b) => (a < b ? a : b)), pack.trialDays))}.`);
    }
    if (pack.perMonth !== null && days.filter((d) => d.slice(0, 7) === w.day.slice(0, 7)).length >= pack.perMonth) {
      const month = MONTHS[Number(w.day.slice(5, 7)) - 1];
      add("month", pack.perMonth === 1 ? `A aula de ${month} já foi marcada.` : `As ${pack.perMonth} aulas de ${month} já foram marcadas.`);
    }
  }
  return out;
}

/** O primeiro motivo, como texto para a tela (null = cabe) */
export const lessonProblem = (want: LessonWant, c: LessonContext): string | null => lessonIssues(want, c)[0]?.text ?? null;

/** Último dia das experimentais: conta da primeira aula que está de pé (null = sem prazo ou nenhuma marcada) */
export function trialUntil(lessons: readonly { slot: string; status: string }[], trialDays: number | null): string | null {
  const days = lessons.filter((l) => l.status !== "CANCELLED").map((l) => l.slot.slice(0, 10));
  return trialDays && days.length ? addDays(days.reduce((a, b) => (a < b ? a : b)), trialDays) : null;
}

export type TrialUse = { total: number; done: number; booked: number; missed: number; /** ainda dá para marcar */ left: number };
/** "2 de 6 feitas": falta conta só se a escola escolheu; desmarcada volta */
export function trialUse(lessons: readonly { status: string }[], total: number, missCounts: boolean): TrialUse {
  const n = (status: string) => lessons.filter((l) => l.status === status).length;
  const [done, booked, missed] = [n("DONE"), n("BOOKED"), n("MISSED")];
  return { total, done, booked, missed, left: Math.max(0, total - done - booked - (missCounts ? missed : 0)) };
}
