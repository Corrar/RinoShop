/**
 * Monta as aulas sozinho: repete dia da semana, hora e professor, espalha pela semana e começa cedo. Puro e sem
 * sorteio: a mesma agenda dá a mesma resposta. Serve ao aluno ("Montar minhas aulas") e à sugestão do professor.
 *
 * 1. Separa os horários em que UMA aula cabe (lessonIssues, a mesma conferência do servidor).
 * 2. Segue cada combinação de dias, hora e professor pelas semanas; dia que não deu vai para outro da mesma semana.
 * 3. Compara com o máximo que cabe pegando sempre o mais cedo: se a rotina couber menos, fica o máximo.
 */
import { fromMinutes, openIntervals, toMinutes } from "./booking";
import { addDays, diffDays, weekdayOf } from "./calendar-grid";
import { availabilityFits, countText, daysText, lessonIssues, weekStart, type Availability, type LessonAt, type LessonContext, type LessonIssue, type LessonWant } from "./lesson-rules";
import { slotDay } from "./preferred-slot";

export type PlanInput = LessonContext & {
  /** quantas aulas faltam marcar */
  count: number;
  /** passo da agenda, em minutos */
  step: number;
  /** quando o aluno pode ([] ou ausente = qualquer hora) */
  availability?: readonly Availability[];
  /** quantas por semana o aluno quer; nunca passa do limite da escola */
  perWeek?: number | null;
  /** só com este professor (null = o app escolhe) */
  pro?: string | null;
  /** não antes deste dia */
  from?: string | null;
  /** horários que não servem ("AAAA-MM-DD|HH:MM"), para a troca de uma aula */
  avoid?: readonly string[];
};

/** Pronta para gravar em CourseLesson */
export type PlannedLesson = { slot: string; minutes: number; professionalId: string | null; professionalName: string | null };
export type LessonPlan = {
  /** em ordem de data */
  lessons: PlannedLesson[];
  /** "Ter e qui, 19:00" */
  text: string;
  /** datas da rotina que não deram, com o motivo (até 10) */
  skipped: { slot: string; text: string }[];
  /** o que não coube (null = coube tudo) */
  short: { missing: number; code: "none" | "deadline" | "perWeek" | "perDay" | "rest" | "trialsPerWeek" | "proPerDay" | "month" | "availability" | "ahead"; text: string } | null;
};

/** um horário em que cabe uma aula: `i` = dias desde hoje, `who` = ordem do professor no cadastro */
type Cand = { i: number; day: string; wd: number; week: string; start: number; pro: string | null; who: number };
type Cands = Map<number, Cand[]>;
type Spot = { start: number; pro: string | null };

const slotOf = (c: { day: string; start: number }) => `${c.day}|${fromMinutes(c.start)}`;
const sameSpot = (a: Spot, b: Spot) => a.start === b.start && a.pro === b.pro;
const add = <K,>(m: Map<K, number>, k: K, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

/** Os horários em que uma aula cabe sozinha, por dia */
function candidates(o: PlanInput): Cands {
  const today = slotDay(o.now, 0, o.tz);
  const avoid = new Set(o.avoid);
  const busy = new Map<string, PlanInput["busy"]>();
  for (const b of o.busy) busy.set(b.day, [...(busy.get(b.day) ?? []), b]);
  const pros: { id: string | null; days: number[] | null }[] = o.pros.length ? o.pros : [{ id: null, days: null }];
  const out: Cands = new Map();
  for (let i = 0; i <= o.limits.daysAhead; i++) {
    const day = addDays(today, i);
    if (o.from && day < o.from) continue;
    const wd = weekdayOf(day);
    const ctx = { ...o, busy: busy.get(day) ?? [] };
    const starts = new Set<number>();
    for (const [a, b] of openIntervals(o.openingHours, wd)) for (let t = a; o.step > 0 && t + o.minutes <= b; t += o.step) starts.add(t);
    const list: Cand[] = [];
    for (const start of [...starts].sort((x, y) => x - y)) {
      if (!availabilityFits(o.availability ?? [], day, start, o.minutes) || avoid.has(slotOf({ day, start }))) continue;
      pros.forEach((p, who) => {
        if ((o.pro && p.id !== o.pro) || (p.days && !p.days.includes(wd))) return;
        if (!lessonIssues({ day, start, pro: p.id }, ctx).length) list.push({ i, day, wd, week: weekStart(day), start, pro: p.id, who });
      });
    }
    if (list.length) out.set(i, list);
  }
  return out;
}

/** As contas das aulas escolhidas juntas; as já marcadas entram no começo */
function book(o: PlanInput, weekCap: number) {
  const { limits: r, pack } = o;
  const today = slotDay(o.now, 0, o.tz);
  const weeks = new Map<string, number>();
  const days = new Map<string, number>();
  const pros = new Map<string, number>();
  const trials = new Map<string, number>();
  const months = new Map<string, number>();
  let first = Infinity;
  let last = -Infinity;
  for (const l of o.lessons) {
    const week = weekStart(l.day);
    if (l.mine) {
      add(weeks, week);
      add(days, l.day);
    }
    if (l.trial) add(trials, week);
    if (pack && l.enrollmentId === pack.id) {
      add(months, l.day.slice(0, 7));
      const i = diffDays(today, l.day);
      first = Math.min(first, i);
      last = Math.max(last, i);
    }
  }
  /** aulas do dia que contam para o professor: as dele e as que ocupam todos */
  const proDay = (c: Cand) => {
    const key = `${c.day}|${c.pro}`;
    if (!pros.has(key)) pros.set(key, o.lessons.filter((l) => l.day === c.day && (c.pro === null || l.pros.some((p) => p === null || p === c.pro))).length);
    return pros.get(key)!;
  };
  const list: Cand[] = [];
  const fits = (c: Cand): boolean => {
    if (list.length >= o.count) return false;
    const month = c.day.slice(0, 7);
    let [inDay, inWeek, inMonth, his, a, b] = [0, 0, 0, 0, Math.min(first, c.i), Math.max(last, c.i)];
    for (const x of list) {
      if (x.week === c.week) inWeek++;
      if (pack && x.day.startsWith(month)) inMonth++;
      if (x.i < a) a = x.i;
      if (x.i > b) b = x.i;
      if (x.i !== c.i) {
        if (Math.abs(x.i - c.i) <= r.restDays) return false;
        continue;
      }
      inDay++;
      const gap = x.pro === c.pro ? r.gapMin : 0;
      if (x.pro === c.pro) his++;
      if (x.start < c.start + o.minutes + gap && c.start < x.start + o.minutes + gap) return false;
    }
    if (r.perDay !== null && (days.get(c.day) ?? 0) + inDay >= r.perDay) return false;
    if ((weeks.get(c.week) ?? 0) + inWeek >= weekCap) return false;
    if (o.trial && r.trialsPerWeek !== null && (trials.get(c.week) ?? 0) + inWeek >= r.trialsPerWeek) return false;
    if (pack && pack.perMonth !== null && (months.get(month) ?? 0) + inMonth >= pack.perMonth) return false;
    if (pack && pack.trialDays !== null && b - a > pack.trialDays) return false;
    return r.proPerDay === null || proDay(c) + his < r.proPerDay;
  };
  return { list, fits, taken: (day: string) => (days.get(day) ?? 0) > 0, anchored: first !== Infinity };
}

/** Sempre a mais cedo que cabe. Com prazo desde a primeira aula, tenta cada dia de começo e fica com o que couber mais */
function earliest(o: PlanInput, cands: Cands, like?: Map<number, Spot>): Cand[] {
  const cap = Math.min(o.limits.perWeek ?? Infinity, o.perWeek || Infinity);
  const days = [...cands.keys()];
  const near = (c: Cand) => {
    const s = like?.get(c.wd);
    return s ? Math.abs(c.start - s.start) * 2 + (c.pro === s.pro ? 0 : 1) : 0;
  };
  let best: Cand[] = [];
  for (const from of days) {
    const b = book(o, cap);
    for (const i of days) {
      if (i < from) continue;
      if (b.list.length >= o.count || (o.pack?.trialDays && !b.anchored && i > from + o.pack.trialDays)) break;
      const list = cands.get(i)!;
      for (const c of like ? [...list].sort((x, y) => near(x) - near(y)) : list) if (b.fits(c)) b.list.push(c);
    }
    if (b.list.length > best.length) best = b.list;
    if (best.length >= o.count || !o.pack?.trialDays || b.anchored) break;
  }
  return best;
}

/** os dias com horário livre, agrupados pela semana */
type Weeks = Map<string, Cand[][]>;
function weeksOf(cands: Cands, from: number): Weeks {
  const weeks: Weeks = new Map();
  for (const [i, list] of cands) if (i >= from) weeks.set(list[0].week, [...(weeks.get(list[0].week) ?? []), list]);
  return weeks;
}

/** Segue a rotina semana a semana; o dia que não deu procura outro da mesma semana */
function follow(o: PlanInput, weeks: Weeks, at: Map<number, Spot>): { list: Cand[]; exact: number } {
  const b = book(o, at.size);
  let exact = 0;
  const near = (list: Cand[], s: Spot) => {
    let best: Cand | undefined;
    let far = Infinity;
    for (const c of list) {
      const d = Math.abs(c.start - s.start) * 2 + (c.pro === s.pro ? 0 : 1);
      if (d < far && b.fits(c)) [best, far] = [c, d];
    }
    return best;
  };
  for (const [week, days] of weeks) {
    if (b.list.length >= o.count) break;
    const owed: { i: number; spot: Spot }[] = [];
    for (let n = 0; n < 7; n++) {
      const wd = (n + 1) % 7;
      const spot = at.get(wd);
      if (!spot) continue;
      const day = addDays(week, n);
      const today = days.find((d) => d[0].wd === wd);
      const c = today?.find((x) => sameSpot(x, spot) && b.fits(x)) ?? (today && near(today, spot));
      if (c) {
        b.list.push(c);
        if (sameSpot(c, spot)) exact++;
      } else if (!b.taken(day)) owed.push({ i: n, spot });
    }
    // só depois da semana: a troca não toma o lugar de um dia da rotina
    for (const { i, spot } of owed) {
      const other = [...days].sort((x, y) => Math.abs(((x[0].wd + 6) % 7) - i) - Math.abs(((y[0].wd + 6) % 7) - i));
      for (const list of other) {
        const c = near(list, spot);
        if (!c) continue;
        b.list.push(c);
        break;
      }
    }
  }
  return { list: b.list.sort((x, y) => x.i - y.i || x.start - y.start), exact };
}

/** Todas as escolhas de `k` dias da lista */
function combos(days: number[], k: number): number[][] {
  if (k === 0) return [[]];
  return days.flatMap((d, i) => combos(days.slice(i + 1), k - 1).map((rest) => [d, ...rest]));
}
/** menor distância entre dois dias da rotina, dando a volta na semana */
const spacing = (days: number[]) => (days.length < 2 ? 7 : Math.min(...days.map((d, i) => (i + 1 < days.length ? days[i + 1] - d : days[0] + 7 - d))));

/** O que o aluno já costuma fazer nesta matrícula, por dia da semana (a mais recente vale) */
function habits(o: PlanInput): Map<number, Spot> {
  const mine = o.lessons.filter((l) => l.mine && l.enrollmentId === o.pack?.id).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
  return new Map(mine.map((l) => [weekdayOf(l.day), { start: l.start, pro: l.pros[0] ?? null }]));
}

const lower = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

const MAX_TRIES = 24;
/** A melhor rotina. `most`: o máximo que cabe, para parar de procurar */
function routine(o: PlanInput, cands: Cands, from: number, most: number): { list: Cand[]; at: Map<number, Spot> } {
  const cap = Math.min(7, o.limits.perWeek ?? 7, o.perWeek || 7);
  // sem pedido do aluno, duas por semana; no pacote, o que ele precisa para usar o mês
  const target = Math.min(cap, o.count, o.perWeek || (o.pack?.perMonth ? Math.ceil(o.pack.perMonth / 4) : 2));
  const weeks = weeksOf(cands, from);
  const who = new Map<string | null, number>();
  /** em quantas datas cada hora e professor está livre, por dia da semana */
  const free = new Map<number, Map<string, { spot: Spot; n: number }>>();
  const all = new Map<string, { spot: Spot; n: number }>();
  const key = (s: Spot) => `${s.start}|${s.pro}`;
  for (const [i, list] of cands) {
    if (i < from) continue;
    for (const c of list) {
      who.set(c.pro, c.who);
      const spot = { start: c.start, pro: c.pro };
      if (!free.has(c.wd)) free.set(c.wd, new Map());
      for (const m of [free.get(c.wd)!, all]) m.set(key(spot), { spot, n: (m.get(key(spot))?.n ?? 0) + 1 });
    }
  }
  const usual = habits(o);
  const order = (a: Spot, b: Spot) => a.start - b.start || (who.get(a.pro) ?? 99) - (who.get(b.pro) ?? 99);
  const spots = [...all.values()].map((x) => x.spot).sort(order);
  const own = new Map<number, Spot>();
  for (const [wd, m] of free) {
    const best = [...m.values()].sort((a, b) => b.n - a.n || all.get(key(b.spot))!.n - all.get(key(a.spot))!.n || order(a.spot, b.spot))[0].spot;
    const kept = usual.get(wd);
    own.set(wd, kept && m.has(key(kept)) ? kept : best);
  }
  const weekdays = [...free.keys()].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

  let best: { list: Cand[]; at: Map<number, Spot> } = { list: [], at: new Map() };
  let score: number[] | null = null;
  const tryIt = (days: number[], spotOf: (wd: number) => Spot, rank: number) => {
    const at = new Map(days.map((wd) => [wd, spotOf(wd)]));
    const { list, exact } = follow(o, weeks, at);
    if (!list.length) return;
    const known = days.filter((wd) => usual.has(wd) && sameSpot(usual.get(wd)!, at.get(wd)!)).length;
    // trocar uma aula de professor ou de hora pesa o mesmo que ter dois professores ou duas horas na rotina
    const mixed = new Set([...at.values()].map((s) => s.pro)).size + new Set([...at.values()].map((s) => s.start)).size - 2;
    const mine = [-list.length, Math.abs(days.length - target), -known, list.length - exact + mixed, -spacing(days.map((d) => (d + 6) % 7)), list[list.length - 1].i, list[0].i, rank];
    if (!score || lower(mine, score)) [score, best] = [mine, { list, at }];
  };
  const sizes = Array.from({ length: Math.min(cap, o.count, weekdays.length) }, (_, i) => i + 1).sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || b - a);
  for (const k of sizes) {
    // já coube tudo com um passo mais perto do pedido
    if (best.list.length >= most) break;
    for (const days of combos(weekdays, k)) {
      const dates = (s: Spot) => days.reduce((n, wd) => n + free.get(wd)!.get(key(s))!.n, 0);
      const good = spots.map((spot, rank) => ({ spot, rank })).filter(({ spot }) => days.every((wd) => free.get(wd)!.has(key(spot))));
      // as horas com mais datas livres bastam: agenda grande não trava o servidor
      const tries = good.length > MAX_TRIES ? good.map((g) => ({ ...g, n: dates(g.spot) })).sort((a, b) => b.n - a.n || a.rank - b.rank).slice(0, MAX_TRIES) : good;
      for (const { spot, rank } of tries) tryIt(days, () => spot, rank);
      tryIt(days, (wd) => own.get(wd)!, spots.length);
    }
  }
  return best;
}

/** "Ter e qui, 19:00" */
export function planText(lessons: readonly { slot: string }[]): string {
  const byTime = new Map<string, number[]>();
  for (const { slot } of lessons) byTime.set(slot.slice(11), [...(byTime.get(slot.slice(11)) ?? []), weekdayOf(slot.slice(0, 10))]);
  if (byTime.size > 2) return "Dias e horários variados";
  const first = (days: number[]) => Math.min(...days.map((d) => (d + 6) % 7));
  return [...byTime]
    .sort((a, b) => first(a[1]) - first(b[1]) || a[0].localeCompare(b[0]))
    .map(([time, days]) => `${daysText(days)}, ${time}`)
    .join(" · ");
}

/** Por que não coube tudo: a primeira regra que, sem ela, deixaria marcar mais */
function shortReason(o: PlanInput, cands: Cands, got: number): NonNullable<LessonPlan["short"]> {
  const missing = o.count - got;
  if (!cands.size) return { missing, code: "none", text: o.availability?.length ? "Nenhum horário livre nos dias que o aluno pode." : "Nenhum horário livre na agenda." };
  const { limits: r, pack } = o;
  const fit = `só ${got === 1 ? "cabe 1" : `cabem ${got}`} das ${o.count}`;
  const Fit = `S${fit.slice(1)}`;
  const more = (x: Partial<PlanInput>) => {
    const loose = { ...o, ...x };
    return earliest(loose, candidates(loose)).length > got;
  };
  const cap = o.perWeek && r.perWeek ? Math.min(o.perWeek, r.perWeek) : o.perWeek || r.perWeek;
  if (pack?.trialDays && more({ pack: { ...pack, trialDays: null } })) return { missing, code: "deadline", text: `${Fit} no prazo de ${pack.trialDays} dias.` };
  if (cap && more({ perWeek: null, limits: { ...r, perWeek: null } })) return { missing, code: "perWeek", text: `Com até ${cap} por semana, ${fit} em ${r.daysAhead} dias.` };
  if (r.restDays && more({ limits: { ...r, restDays: 0 } })) return { missing, code: "rest", text: `Com ${countText(r.restDays, "dia", "dias")} de descanso, ${fit} em ${r.daysAhead} dias.` };
  if (pack?.perMonth && more({ pack: { ...pack, perMonth: null } })) return { missing, code: "month", text: `${Fit}: o pacote tem ${countText(pack.perMonth, "aula", "aulas")} por mês.` };
  if (o.trial && r.trialsPerWeek && more({ limits: { ...r, trialsPerWeek: null } })) return { missing, code: "trialsPerWeek", text: `${Fit}: a escola dá até ${countText(r.trialsPerWeek, "experimental", "experimentais")} por semana.` };
  if (r.proPerDay && more({ limits: { ...r, proPerDay: null } })) return { missing, code: "proPerDay", text: `${Fit}: os dias dos professores estão cheios.` };
  if (o.availability?.length && more({ availability: [] })) return { missing, code: "availability", text: `${Fit} nos dias que o aluno pode.` };
  if (r.perDay && !more({ limits: { ...r, daysAhead: r.daysAhead + 60 } }) && more({ limits: { ...r, perDay: null } })) return { missing, code: "perDay", text: `Com até ${countText(r.perDay, "aula", "aulas")} por dia, ${fit} em ${r.daysAhead} dias.` };
  return { missing, code: "ahead", text: `${Fit} nos próximos ${r.daysAhead} dias.` };
}

/** motivos que vêm da própria rotina, e não de um dia que não deu */
const QUIET = new Set(["past", "lead", "perWeek", "perDay", "rest", "month", "trialsPerWeek", "deadline"]);

/** As datas da rotina que ficaram de fora, entre a primeira e a última aula */
function skippedDates(o: PlanInput, list: Cand[], at: Map<number, Spot>, short: boolean): LessonPlan["skipped"] {
  if (!list.length) return [];
  const last = short ? o.limits.daysAhead : list[list.length - 1].i;
  const start = list.reduce((m, c) => Math.min(m, c.i), last);
  const planned: LessonAt[] = list.map((c) => ({ id: "", enrollmentId: o.pack?.id ?? "", day: c.day, start: c.start, end: c.start + o.minutes, pros: [c.pro], trial: o.trial, mine: true }));
  const out: LessonPlan["skipped"] = [];
  for (let i = start; i <= last && out.length < 10; i++) {
    const day = addDays(list[0].day, i - list[0].i);
    const spot = at.get(weekdayOf(day));
    if (!spot || list.some((c) => c.i === i && sameSpot(c, spot))) continue;
    const why = lessonIssues({ day, ...spot }, { ...o, lessons: [...o.lessons, ...planned.filter((l) => l.day !== day)] }).find((x) => !QUIET.has(x.code));
    if (why) out.push({ slot: slotOf({ day, start: spot.start }), text: why.text });
  }
  return out;
}

/** Monta até `count` aulas. Nunca devolve uma que a conferência do servidor recusaria */
export function planLessons(o: PlanInput): LessonPlan {
  const count = Math.max(0, Math.trunc(o.count));
  if (!count) return { lessons: [], text: "", skipped: [], short: null };
  const input = { ...o, count };
  const cands = candidates(input);
  const most = earliest(input, cands);
  let { list, at } = routine(input, cands, 0, most.length);
  // com prazo desde a primeira aula, começar mais tarde pode render mais
  if (list.length < most.length && most[0].i > 0) {
    const later = routine(input, cands, most[0].i, most.length);
    if (later.list.length > list.length) ({ list, at } = later);
  }
  if (list.length < most.length) {
    const like = earliest(input, cands, at);
    list = like.length >= most.length ? like : most;
  }
  list = [...list].sort((a, b) => a.i - b.i || a.start - b.start);
  const names = new Map(o.pros.map((p) => [p.id, p.name]));
  const lessons = list.map((c) => ({ slot: slotOf(c), minutes: o.minutes, professionalId: c.pro, professionalName: c.pro === null ? null : (names.get(c.pro) ?? null) }));
  const missing = count - lessons.length;
  return { lessons, text: planText(lessons), skipped: skippedDates(input, list, at, missing > 0), short: missing ? shortReason(input, cands, lessons.length) : null };
}

/** Aula escolhida, na tela ou no servidor; professor null = qualquer um que possa (ou escola sem professores) */
export type LessonChoice = { slot: string; professionalId: string | null };

/** As aulas já escolhidas e ainda não gravadas entram na conta como do aluno */
export function withChoices<T extends LessonContext>(c: T, keep: readonly LessonChoice[]): T {
  const extra: LessonAt[] = keep.map((k, i) => {
    const start = toMinutes(k.slot.slice(11));
    return { id: `escolhida-${i}`, enrollmentId: c.pack?.id ?? "", day: k.slot.slice(0, 10), start, end: start + c.minutes, pros: [k.professionalId], trial: c.trial, mine: true };
  });
  return extra.length ? { ...c, lessons: [...c.lessons, ...extra] } : c;
}

/** Quem dá esta aula: o pedido ou o primeiro que pode. `issues` vazio = cabe; senão, os motivos de quem chega mais perto */
export function resolveChoice(c: LessonContext, choice: LessonChoice): { want: LessonWant; issues: LessonIssue[] } {
  const at = { day: choice.slot.slice(0, 10), start: toMinutes(choice.slot.slice(11)) };
  const who = choice.professionalId !== null || !c.pros.length ? [choice.professionalId] : c.pros.map((p) => p.id);
  const all = who.map((pro) => ({ want: { ...at, pro }, issues: lessonIssues({ ...at, pro }, c) }));
  const weight = (x: { issues: LessonIssue[] }) => x.issues.reduce((n, i) => n + (i.hard ? 100 : 1), 0);
  return all.reduce((best, x) => (weight(x) < weight(best) ? x : best));
}

const SHORT_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Os horários em que cabe mais uma aula, somando as já escolhidas em `keep`: para marcar ou trocar uma. Só dias com horário */
export function openTimes(o: Omit<PlanInput, "count">, keep: readonly LessonChoice[] = []): { day: string; label: string; times: string[] }[] {
  const today = slotDay(o.now, 0, o.tz);
  const input = withChoices({ ...o, count: 1 }, keep);
  return [...candidates(input)].map(([i, list]) => {
    const day = addDays(today, i);
    return { day, label: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : `${SHORT_DAYS[weekdayOf(day)]} ${day.slice(8)}/${day.slice(5, 7)}`, times: [...new Set(list.map((c) => fromMinutes(c.start)))] };
  });
}

/** Experimental dentro da turma: as próximas aulas dela (courseSessions), sem passar do prazo desde a primeira */
export function planClassLessons(sessions: readonly string[], count: number, trialDays: number | null): string[] {
  const until = trialDays && sessions.length ? addDays(sessions[0].slice(0, 10), trialDays) : null;
  return sessions.slice(0, Math.max(0, count)).filter((s) => !until || s.slice(0, 10) <= until);
}
