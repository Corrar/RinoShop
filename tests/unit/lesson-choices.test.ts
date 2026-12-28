/** As contas por cima do montador: quanto falta marcar, aula de turma, conferência de várias aulas e os textos dos avisos. */
import { describe, expect, it } from "vitest";
import { canCustomerCancel, lessonUse } from "@/lib/enrollment";
import { checkChoices, planFor, studentProblem, type ChoiceContext } from "@/lib/lesson-choices";
import { askText, dayLabel, lessonsText, suggestMessage } from "@/lib/lesson-text";
import { DEFAULT_RULES } from "@/lib/lesson-rules";

// segunda, 28/12/2026, 10:00 na loja (UTC-4)
const NOW = new Date("2026-12-28T10:00:00-04:00");
const TODAY = "2026-12-28";
const HOURS = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "21:00"]]])));
const BIA = { id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] };
const LEO = { id: "leo", name: "Leo", days: [2, 4] };
const ctx = (o: Partial<ChoiceContext> = {}): ChoiceContext => ({
  now: NOW, tz: "America/Campo_Grande", openingHours: HOURS, pros: [BIA, LEO], step: 30, limits: DEFAULT_RULES, busy: [], own: [], lessons: [], minutes: 60, trial: true,
  pack: { id: "", trialDays: 30, perMonth: null }, availability: [], perWeek: null, pro: null, sessions: null, taken: [], ...o,
});
const at = (slot: string, professionalId: string | null = null) => ({ slot, professionalId });
const codes = (r: ReturnType<typeof checkChoices>) => r.problems.map((p) => [p.slot, p.issues.map((i) => i.code)]);

describe("quanto falta marcar", () => {
  const trial = { kind: "TRIAL", status: "CONFIRMED", lessonsMonth: null, lessonsTotal: 6, trialDays: 15, missCounts: true };
  it("experimentais: feitas, marcadas e o prazo desde a primeira", () => {
    const lessons = [{ slot: "2026-12-15|19:00", status: "CANCELLED" }, { slot: "2026-12-17|19:00", status: "DONE" }, { slot: "2026-12-29|19:00", status: "BOOKED" }];
    expect(lessonUse({ ...trial, lessons }, DEFAULT_RULES, TODAY)).toMatchObject({ trial: { total: 6, done: 1, booked: 1, left: 4 }, until: "2027-01-01", toBook: 4, months: [] });
    // passou do prazo, ou o pedido acabou: não marca mais
    expect(lessonUse({ ...trial, lessons: [{ slot: "2026-12-01|19:00", status: "DONE" }] }, DEFAULT_RULES, TODAY)).toMatchObject({ toBook: 0, trial: { left: 5 } });
    expect(lessonUse({ ...trial, status: "DONE", lessons: [] }, DEFAULT_RULES, TODAY)?.toBook).toBe(0);
  });
  it("pacote: os meses que a agenda alcança, sem prometer o que não cabe nos dias que sobram", () => {
    const pack = { kind: "ENROLL", status: "CONFIRMED", lessonsMonth: 8, lessonsTotal: null, trialDays: null, missCounts: true };
    const u = lessonUse({ ...pack, lessons: [{ slot: "2027-01-05|19:00", status: "BOOKED" }] }, DEFAULT_RULES, TODAY)!;
    expect(u.months).toEqual([{ month: "2026-12", used: 0, left: 8 }, { month: "2027-01", used: 1, left: 7 }]);
    // sobram 4 dias de dezembro, com 2 aulas por semana
    expect(u).toMatchObject({ trial: null, until: null, toBook: 9 });
    expect(lessonUse({ ...pack, lessonsMonth: 31, lessons: [] }, { ...DEFAULT_RULES, perWeek: null, perDay: null, daysAhead: 90 }, TODAY)!.toBook).toBe(31);
    // o limite por semana cresce para caber o pacote
    expect(lessonUse({ ...pack, lessonsMonth: 12, lessons: [] }, DEFAULT_RULES, TODAY)!.limits.perWeek).toBe(3);
  });
  it("matrícula em turma não tem aula para marcar", () => {
    expect(lessonUse({ kind: "ENROLL", status: "CONFIRMED", lessonsMonth: null, lessonsTotal: null, trialDays: null, missCounts: true, lessons: [] }, DEFAULT_RULES, TODAY)).toBeNull();
  });
});

describe("desistir das experimentais", () => {
  const can = (status: string, slots: string[], askedAt: Date | null = null) => canCustomerCancel({ kind: "TRIAL", status, askedAt, lessons: slots.map((slot) => ({ slot, status: "BOOKED" })) }, NOW, "America/Campo_Grande");
  it("enquanto houver o que cancelar", () => {
    expect(can("NEW", [])).toBe(true);
    expect(can("CONFIRMED", ["2026-12-28|09:00", "2026-12-29|09:00"])).toBe(true);
    expect(can("CONFIRMED", ["2026-12-28|09:00"])).toBe(false);
    expect(can("CONFIRMED", ["2026-12-28|09:00"], NOW)).toBe(true);
    expect(can("DECLINED", ["2026-12-29|09:00"])).toBe(false);
  });
});

describe("várias aulas de uma vez", () => {
  it("escolhe quem dá cada uma, e uma conta com a outra", () => {
    const ok = checkChoices(ctx(), [at("2027-01-05|19:00"), at("2026-12-29|19:00", "leo")]);
    expect(ok.problems).toEqual([]);
    expect(ok.lessons).toEqual([{ slot: "2026-12-29|19:00", minutes: 60, professionalId: "leo", professionalName: "Leo" }, { slot: "2027-01-05|19:00", minutes: 60, professionalId: "bia", professionalName: "Bia" }]);
    expect(codes(checkChoices(ctx(), [at("2026-12-29|19:00"), at("2026-12-29|19:30"), at("2026-12-30|19:00"), at("2026-12-31|19:00")]))).toEqual([
      ["2026-12-29|19:30", ["own", "perDay"]],
      ["2026-12-30|19:00", ["perWeek"]],
      ["2026-12-31|19:00", ["perWeek"]],
    ]);
  });
  it("horário ocupado só com os dois professores ocupados", () => {
    const busy = [{ day: "2026-12-29", start: 1140, end: 1200, pro: "bia" }];
    expect(checkChoices(ctx({ busy }), [at("2026-12-29|19:00")]).lessons[0].professionalId).toBe("leo");
    expect(codes(checkChoices(ctx({ busy }), [at("2026-12-29|19:00", "bia")]))).toEqual([["2026-12-29|19:00", ["taken"]]]);
  });
  it("o aluno só marca na grade da agenda, e lê o motivo no jeito dele", () => {
    const say = (list: Parameters<typeof checkChoices>[1], o?: Partial<ChoiceContext>) => studentProblem(ctx(o), checkChoices(ctx(o), list));
    expect(say([at("2026-12-29|19:00")])).toBeNull();
    expect(say([at("2026-12-29|19:07")])).toBe("Esse horário não está mais disponível. Escolha outro.");
    expect(say([at("2026-12-26|19:00")])).toBe("Esse horário não está mais disponível. Escolha outro.");
    expect(say([at("2026-12-29|19:00")], { busy: [{ day: "2026-12-29", start: 0, end: 1440, pro: null }] })).toBe("Esse horário acabou de ser marcado. Escolha outro.");
    expect(say([at("2026-12-29|19:00")], { own: [{ day: "2026-12-29", start: 1140, end: 1200 }] })).toBe("Você já tem aula nesse horário.");
    expect(say([at("2026-12-29|19:00"), at("2026-12-29|20:00")])).toBe("Ter 29/12, 20:00: Passa do limite de 1 aula por dia.");
  });
});

describe("aulas dentro da turma", () => {
  const sessions = ["2026-12-29|19:00", "2026-12-31|19:00", "2027-01-05|19:00", "2027-01-07|19:00", "2027-01-12|19:00"];
  const inClass = (o: Partial<ChoiceContext> = {}) => ctx({ sessions, minutes: 90, pack: { id: "", trialDays: 7, perMonth: null }, ...o });
  it("as próximas da turma, sem passar do prazo, e nunca por cima de outra aula do aluno", () => {
    const p = planFor(inClass(), 6, []);
    expect(p.plan.lessons.map((l) => l.slot)).toEqual(sessions.slice(0, 3));
    expect(p.plan).toMatchObject({ text: "Ter e qui, 19:00", short: { missing: 3, code: "deadline", text: "Só cabem 3 das 6 no prazo de 7 dias." } });
    expect(p.days.map((d) => [d.label, d.times])).toEqual([["Amanhã", ["19:00"]], ["Qui 31/12", ["19:00"]], ["Ter 05/01", ["19:00"]], ["Qui 07/01", ["19:00"]], ["Ter 12/01", ["19:00"]]]);
    expect(planFor(inClass({ own: [{ day: "2026-12-29", start: 1200, end: 1260 }] }), 1, []).plan.lessons[0].slot).toBe("2026-12-31|19:00");
  });
  it("com uma já marcada, o prazo conta dela; a que está em `keep` não se repete", () => {
    const p = planFor(inClass({ taken: ["2026-12-24|19:00"] }), 5, []);
    expect(p.plan.lessons.map((l) => l.slot)).toEqual(sessions.slice(0, 2));
    const q = planFor(inClass(), 2, [at(sessions[0])]);
    expect(q.plan).toMatchObject({ lessons: [{ slot: sessions[1], minutes: 90, professionalId: null }], short: null });
    expect(q.days.map((d) => d.day)).toEqual(["2026-12-31", "2027-01-05"]);
  });
  it("só aceita aula que existe na turma", () => {
    expect(codes(checkChoices(inClass(), [at(sessions[0]), at("2026-12-30|19:00"), at(sessions[3])]))).toEqual([["2026-12-30|19:00", ["gone"]], ["2027-01-07|19:00", ["deadline"]]]);
    expect(checkChoices(inClass(), [at(sessions[0], "bia")]).lessons[0]).toEqual({ slot: sessions[0], minutes: 90, professionalId: null, professionalName: null });
  });
});

it("a sugestão do pacote não reclama do que é normal nele; das experimentais, diz o que não coube", () => {
  const pack = planFor(ctx({ trial: false, pack: { id: "m1", trialDays: null, perMonth: 8 } }), 12, []);
  expect(pack.plan.lessons.length).toBeGreaterThan(6);
  expect(pack.plan.short).toBeNull();
  expect(planFor(ctx({ limits: { ...DEFAULT_RULES, daysAhead: 7 } }), 6, []).plan.short?.missing).toBeGreaterThan(0);
  // três das seis já escolhidas: monta as outras três
  const three = planFor(ctx(), 6, []).plan.lessons.slice(0, 3);
  expect(planFor(ctx(), 6, three).plan.lessons).toHaveLength(3);
});

describe("textos", () => {
  it("dia curto", () => expect(["2026-12-28", "2026-12-29", "2027-01-05"].map((d) => dayLabel(d, TODAY))).toEqual(["Hoje", "Amanhã", "Ter 05/01"]));
  it("uma aula vai inteira; várias, a rotina e a primeira", () => {
    const l = (slot: string) => ({ slot, professionalName: "Bia" });
    expect(lessonsText([l("2026-12-29|19:00")])).toBe("terça, 29/12, às 19:00 · com Bia");
    expect(lessonsText([l("2026-12-29|19:00"), l("2026-12-31|19:00")])).toBe("2 aulas: ter e qui, 19:00. A primeira: terça, 29/12, às 19:00 · com Bia");
    expect(lessonsText([])).toBe("");
  });
  it("quando pode", () => {
    expect(askText({ availability: [{ day: 2, start: 1080, end: 1380 }], perWeek: 2, availabilityNote: "Saio do trabalho às 18" })).toBe("Ter à noite · 2 por semana\n“Saio do trabalho às 18”");
  });
  it("conversa pronta com a sugestão", () => {
    const m = suggestMessage({ name: "Ana Exemplo", storeName: "Escola Exemplo", courseName: "Inglês", trial: true, lessons: [{ slot: "2026-12-29|19:00", professionalName: "Bia" }, { slot: "2026-12-31|19:00", professionalName: "Bia" }] });
    expect(m).toBe("Oi, Ana! Aqui é Escola Exemplo.\nPara as suas aulas experimentais de Inglês, tenho estes horários:\n• terça, 29/12, às 19:00 · com Bia\n• quinta, 31/12, às 19:00 · com Bia\nServe para você?");
    expect(suggestMessage({ name: "Ana", storeName: "Escola Exemplo", courseName: "Inglês", trial: false, lessons: [] })).toBe("Oi, Ana! Aqui é Escola Exemplo.\nQuero combinar os horários das suas aulas de Inglês. Que dias e horas são bons para você?");
  });
});
