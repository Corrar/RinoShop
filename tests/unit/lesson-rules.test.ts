import { describe, expect, it } from "vitest";
import {
  availabilityFits,
  availabilityText,
  DEFAULT_RULES,
  lessonIssues,
  lessonProblem,
  lessonRulesError,
  packLimits,
  parseAvailability,
  parseLessonRules,
  rulesSummary,
  trialFitWarning,
  trialUse,
  weekStart,
  type LessonAt,
  type LessonContext,
} from "@/lib/lesson-rules";

const BIA = { id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] };
const LEO = { id: "leo", name: "Leo", days: [2, 4, 6] };
const HOURS = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "12:00"], ["13:30", "21:00"]]])));
// segunda, 28/12/2026, 10:00 em São Paulo
const NOW = new Date("2026-12-28T10:00:00-03:00");
const ctx = (o: Partial<LessonContext> = {}): LessonContext => ({ now: NOW, tz: "America/Sao_Paulo", openingHours: HOURS, pros: [BIA, LEO], limits: DEFAULT_RULES, busy: [], own: [], lessons: [], minutes: 60, trial: true, pack: null, ...o });
let n = 0;
const at = (day: string, start: number, o: Partial<LessonAt> = {}): LessonAt => ({ id: `l${++n}`, enrollmentId: "e1", day, start, end: start + 60, pros: ["bia"], trial: true, mine: true, ...o });
const codes = (want: Parameters<typeof lessonIssues>[0], o: Partial<LessonContext> = {}) => lessonIssues(want, ctx(o)).map((i) => i.code);
const TUE = "2026-12-29";
const want = (day = TUE, start = 1140, pro: string | null = "bia") => ({ day, start, pro });

describe("regras da escola", () => {
  it("vazio, lixo e parcial viram os padrões prontos", () => {
    for (const v of [null, undefined, "x", "{", [], {}, { perWeek: 0, perDay: "2", restDays: 9, gapMin: -1, leadHours: 1.5, daysAhead: 900, pilot: { holdHours: 5, remind: "não" } }]) expect(parseLessonRules(v)).toEqual(DEFAULT_RULES);
    expect(DEFAULT_RULES).toEqual({ perWeek: 2, perDay: 1, restDays: 0, gapMin: 0, proPerDay: null, trialsPerWeek: null, leadHours: 12, daysAhead: 30, pilot: { remind: true, autoDone: true, queue: true, holdHours: 48, invite: true } });
  });
  it("null é sem limite, e o que foi salvo volta igual", () => {
    const r = parseLessonRules({ perWeek: null, perDay: null, restDays: 1, gapMin: 10, proPerDay: 6, trialsPerWeek: 10, leadHours: 0, daysAhead: 60, pilot: { remind: false, holdHours: 72 } });
    expect(r).toMatchObject({ perWeek: null, perDay: null, restDays: 1, gapMin: 10, proPerDay: 6, trialsPerWeek: 10, leadHours: 0, daysAhead: 60, pilot: { remind: false, autoDone: true, queue: true, holdHours: 72, invite: true } });
    expect(parseLessonRules(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(parseLessonRules(JSON.stringify(r))).toEqual(r);
  });
  it("ao salvar, número fora do limite é dito em vez de sumir", () => {
    expect(lessonRulesError(DEFAULT_RULES)).toBeNull();
    expect(lessonRulesError({ ...DEFAULT_RULES, perWeek: 40 })).toBe("Aulas por semana: use de 1 a 14.");
    expect(lessonRulesError({ ...DEFAULT_RULES, gapMin: 90 })).toBe("Intervalo entre aulas: use de 0 a 60.");
    expect(lessonRulesError(null)).toContain("Atualize");
  });
  it("a frase que resume", () => {
    expect(rulesSummary(DEFAULT_RULES)).toBe("Cada aluno: até 2 aulas por semana, 1 por dia. Marca com 12 h de antecedência, até 30 dias à frente.");
    expect(rulesSummary({ ...DEFAULT_RULES, perWeek: null, perDay: null, restDays: 1, gapMin: 10, proPerDay: 6, trialsPerWeek: 1, leadHours: 0 })).toBe(
      "Cada aluno: 1 dia de descanso entre as aulas. Professor: até 6 aulas por dia, 10 min entre elas. Experimentais: até 1 por semana na escola. Marca até 30 dias à frente.",
    );
    expect(rulesSummary({ ...DEFAULT_RULES, perWeek: null, perDay: null })).toBe("Sem limite de aulas por aluno. Marca com 12 h de antecedência, até 30 dias à frente.");
    expect(rulesSummary({ ...DEFAULT_RULES, perWeek: 1, perDay: 1, leadHours: 48 })).toBe("Cada aluno: 1 aula por semana. Marca com 2 dias de antecedência, até 30 dias à frente.");
  });
  it("o pacote vendido cabe nos limites: 12 aulas por mês pedem 3 por semana", () => {
    expect(packLimits(DEFAULT_RULES, 8)).toMatchObject({ perWeek: 2, perDay: 1 });
    expect(packLimits({ ...DEFAULT_RULES, restDays: 2 }, 12)).toMatchObject({ perWeek: 3, perDay: 1, restDays: 1 });
    expect(packLimits(DEFAULT_RULES, 31)).toMatchObject({ perWeek: 8, perDay: 2, restDays: 0 });
    expect(packLimits({ ...DEFAULT_RULES, perWeek: null }, 31).perWeek).toBeNull();
  });
  it("avisa quando as experimentais não cabem no prazo", () => {
    expect(trialFitWarning({ trialLessons: 6, trialDays: 30 }, DEFAULT_RULES)).toBeNull();
    expect(trialFitWarning({ trialLessons: 6, trialDays: null }, DEFAULT_RULES)).toBeNull();
    // seis semanas em 30 dias só começando no sábado ou no domingo: não dá para contar com isso
    expect(trialFitWarning({ trialLessons: 6, trialDays: 30 }, { ...DEFAULT_RULES, perWeek: 1 })).toBe("Com até 1 aula por semana, só cabem 5 das 6 em 30 dias.");
    expect(trialFitWarning({ trialLessons: 6, trialDays: 7 }, DEFAULT_RULES)).toBe("Com até 2 aulas por semana, só cabem 4 das 6 em 7 dias.");
    expect(trialFitWarning({ trialLessons: 6, trialDays: 7 }, { ...DEFAULT_RULES, perWeek: null, restDays: 3 })).toBe("Com 3 dias de descanso, só cabem 2 das 6 em 7 dias.");
  });
});

describe("quando o aluno pode", () => {
  it("junta faixas que se encostam, ordena pela segunda e joga fora o que não vale", () => {
    expect(parseAvailability([{ day: 0, start: 360, end: 720 }, { day: 3, start: 720, end: 1080 }, { day: 3, start: 360, end: 720 }, { day: 1, start: 1080, end: 1200 }, { day: 1, start: 1100, end: 1320 }])).toEqual([
      { day: 1, start: 1080, end: 1320 }, { day: 3, start: 360, end: 1080 }, { day: 0, start: 360, end: 720 },
    ]);
    for (const v of [null, "x", {}, [null, { day: 7, start: 0, end: 60 }, { day: 1, start: 60, end: 60 }, { day: 1, start: -1, end: 60 }, { day: 1, start: 0, end: 1441 }, { day: 1.5, start: 0, end: 60 }]]) expect(parseAvailability(v)).toEqual([]);
    const many = Array.from({ length: 70 }, (_, i) => ({ day: i % 7, start: Math.floor(i / 7) * 120, end: Math.floor(i / 7) * 120 + 60 }));
    expect(parseAvailability(many)).toHaveLength(21);
  });
  it("a aula inteira precisa caber numa faixa; sem faixa, qualquer hora serve", () => {
    const a = parseAvailability([{ day: 2, start: 1080, end: 1200 }]);
    expect([availabilityFits(a, TUE, 1080, 60), availabilityFits(a, TUE, 1140, 60), availabilityFits(a, TUE, 1141, 60), availabilityFits(a, "2026-12-30", 1080, 60), availabilityFits([], TUE, 0, 60)]).toEqual([true, true, false, false, true]);
  });
  it("texto curto", () => {
    const part = { m: [360, 720], t: [720, 1080], n: [1080, 1380] } as const;
    const a = (...x: [number, keyof typeof part][]) => availabilityText(parseAvailability(x.map(([day, p]) => ({ day, start: part[p][0], end: part[p][1] }))));
    expect(a([1, "n"], [3, "n"])).toBe("Seg e qua à noite");
    expect(a([1, "n"], [2, "n"], [3, "n"], [4, "n"], [5, "n"], [6, "m"])).toBe("Seg a sex à noite · Sáb de manhã");
    expect(a([2, "m"], [2, "t"])).toBe("Ter de manhã e à tarde");
    expect(a([2, "m"], [2, "n"])).toBe("Ter de manhã e à noite");
    expect(a([0, "m"], [0, "t"], [0, "n"])).toBe("Dom o dia todo");
    expect(availabilityText(parseAvailability([{ day: 2, start: 1140, end: 1260 }]))).toBe("Ter das 19:00 às 21:00");
    expect(availabilityText([])).toBe("Qualquer dia e horário");
    expect(availabilityText(parseAvailability([1, 2, 3, 4, 5].map((day) => ({ day, start: 600 + day * 30, end: 900 }))), 2)).toBe("Seg das 10:30 às 15:00 · Ter das 11:00 às 15:00 · +3");
  });
});

describe("uma aula contra as outras", () => {
  it("livre: nenhum motivo", () => {
    expect(lessonIssues(want(), ctx())).toEqual([]);
    expect(lessonProblem(want(), ctx())).toBeNull();
  });
  it("sobreposição do mesmo professor nunca passa; de outro professor não atrapalha", () => {
    const busy = [{ day: TUE, start: 1170, end: 1230, pro: "bia" }];
    expect(lessonIssues(want(), ctx({ busy }))).toEqual([{ code: "taken", hard: true, text: "Bia já tem compromisso nesse horário." }]);
    expect(codes(want(TUE, 1140, "leo"), { busy })).toEqual([]);
    expect(codes(want(TUE, 1110), { busy })).toEqual([]);
    expect(codes(want(TUE, 1140, "leo"), { busy: [{ ...busy[0], pro: null }] })).toEqual(["taken"]);
    expect(lessonIssues(want(TUE, 1140, null), ctx({ pros: [], busy }))[0].text).toBe("Esse horário já está ocupado.");
  });
  it("o aluno não fica em dois lugares ao mesmo tempo", () => {
    expect(codes(want(TUE, 1140, "leo"), { own: [{ day: TUE, start: 1140, end: 1200 }] })).toEqual(["own"]);
    expect(codes(want(TUE, 1140, "leo"), { lessons: [at(TUE, 1110)], limits: { ...DEFAULT_RULES, perDay: null } })).toEqual(["own"]);
  });
  it("por dia, por semana (segunda a domingo) e descanso", () => {
    expect(codes(want(), { lessons: [at(TUE, 600)] })).toEqual(["perDay"]);
    // domingo ainda é a mesma semana; segunda já é outra, mesmo virando o ano
    const two = [at("2026-12-30", 600), at("2027-01-03", 600)];
    expect(lessonIssues(want(), ctx({ lessons: two }))).toEqual([{ code: "perWeek", hard: false, text: "Passa do limite de 2 aulas por semana." }]);
    expect(codes(want("2027-01-04"), { lessons: two })).toEqual([]);
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    expect(codes(want("2026-12-31"), { lessons: [at("2027-01-01", 600)], limits: { ...DEFAULT_RULES, restDays: 1 } })).toEqual(["rest"]);
    expect(codes(want("2026-12-30"), { lessons: [at("2027-01-01", 600)], limits: { ...DEFAULT_RULES, restDays: 1 } })).toEqual([]);
    // aula de outro aluno não conta para este
    expect(codes(want(), { lessons: [at(TUE, 600, { mine: false })] })).toEqual([]);
  });
  it("professor: intervalo e máximo por dia; escola: experimentais por semana", () => {
    const other = { mine: false, enrollmentId: "e2" };
    const limits = { ...DEFAULT_RULES, gapMin: 15, proPerDay: 2, trialsPerWeek: 3 };
    expect(lessonIssues(want(), ctx({ limits, lessons: [at(TUE, 1075, other)] }))).toEqual([{ code: "gap", hard: false, text: "Precisa de 15 min livres entre uma aula e outra." }]);
    expect(codes(want(), { limits, lessons: [at(TUE, 1065, other)] })).toEqual([]);
    expect(codes(want(TUE, 1140, "leo"), { limits, lessons: [at(TUE, 1080, other)] })).toEqual([]);
    expect(lessonIssues(want(), ctx({ limits, lessons: [at(TUE, 600, other), at(TUE, 840, other)] }))[0]).toMatchObject({ code: "proPerDay", text: "Bia já tem 2 aulas nesse dia." });
    const three = ["2026-12-28", "2026-12-30", "2026-12-31"].map((d) => at(d, 600, other));
    expect(codes(want(), { limits, lessons: three })).toEqual(["trialsPerWeek"]);
    expect(codes(want(), { limits, lessons: three, trial: false })).toEqual([]);
    expect(codes(want(), { limits, lessons: three.map((l) => ({ ...l, trial: false })) })).toEqual([]);
  });
  it("passado, antecedência e até quando, no relógio da loja", () => {
    expect(lessonIssues(want("2026-12-28", 540), ctx())).toMatchObject([{ code: "past", hard: true }]);
    expect(codes(want("2026-12-28", 1140))).toEqual(["lead"]);
    expect(codes(want("2026-12-28", 1140), { limits: { ...DEFAULT_RULES, leadHours: 9 } })).toEqual([]);
    // em MS são 9:00: faltam 10 horas para as 19:00
    expect(codes(want("2026-12-28", 1140), { tz: "America/Campo_Grande", limits: { ...DEFAULT_RULES, leadHours: 10 } })).toEqual([]);
    expect(codes(want("2026-12-28", 1140), { limits: { ...DEFAULT_RULES, leadHours: 10 } })).toEqual(["lead"]);
    expect(codes(want("2027-01-27"))).toEqual([]);
    expect(codes(want("2027-01-28"))).toEqual(["ahead"]);
  });
  it("fechado e professor de folga são aviso, não proibição", () => {
    expect(lessonIssues(want("2027-01-03", 600), ctx()).map((i) => [i.code, i.hard])).toEqual([["closed", false], ["off", false]]);
    expect(codes(want(TUE, 690))).toEqual(["closed"]);
    expect(lessonIssues(want("2026-12-30", 600, "leo"), ctx())).toEqual([{ code: "off", hard: false, text: "Leo não atende às quartas." }]);
    expect(codes(want(TUE, 600, "zeca"))).toEqual(["gone"]);
  });
  it("prazo das experimentais, da primeira aula, e o mês do pacote", () => {
    const pack = { id: "e1", trialDays: 15, perMonth: null };
    const first = at("2026-12-10", 600);
    expect(codes(want("2026-12-25"), { pack, lessons: [first], now: new Date("2026-12-20T10:00:00-03:00") })).toEqual([]);
    expect(lessonIssues(want(), ctx({ pack, lessons: [first] }))).toEqual([{ code: "deadline", hard: false, text: "O prazo destas aulas vai até 25/12." }]);
    // de outra matrícula não conta
    expect(codes(want(), { pack, lessons: [{ ...first, enrollmentId: "e9" }] })).toEqual([]);
    const month = { id: "e1", trialDays: null, perMonth: 2 };
    const dec = [at("2026-12-01", 600), at("2026-12-08", 600)];
    expect(lessonIssues(want(), ctx({ pack: month, lessons: dec, trial: false }))[0]).toMatchObject({ code: "month", hard: false, text: "As 2 aulas de dezembro já foram marcadas." });
    expect(codes(want("2027-01-05"), { pack: month, lessons: dec, trial: false })).toEqual([]);
  });
  it("contas do pacote de experimentais", () => {
    const l = (status: string) => ({ status });
    expect(trialUse([l("DONE"), l("DONE"), l("BOOKED"), l("CANCELLED"), l("MISSED")], 6, true)).toEqual({ total: 6, done: 2, booked: 1, missed: 1, left: 2 });
    expect(trialUse([l("DONE"), l("MISSED")], 2, false)).toEqual({ total: 2, done: 1, booked: 0, missed: 1, left: 1 });
  });
});
