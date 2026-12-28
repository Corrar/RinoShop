/** Painel da escola: modelos de regra, contadores, "Ocupado toda semana" e o que cada matrícula pede da escola. */
import { describe, expect, it, vi } from "vitest";
import type { PanelClass } from "@/lib/courses-server";
import type { BoardEnrollment } from "@/lib/enrollments";
import { DEFAULT_RULES, LIMIT_RANGE, lessonRulesError, type LessonLimits } from "@/lib/lesson-rules";
import type { WeeklyItem } from "@/lib/agenda-weekly";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { limitText, presetOf, PRESETS, shortRules, step, withPreset } from "@/components/painel/lessons/rules";
import { checkWeekly, emptyWeekly, readWeekly, weekGrid } from "@/components/painel/lessons/weekly";
import { alreadyEnrolling, confirmText, endedMessage, holdText, nearestTime, needsPlan, queuePlaces, replaceChoice, studentGroups, trialOver, trialText, wishText } from "@/components/painel/enrollments/desk";

const matricula = (o: Partial<BoardEnrollment> = {}): BoardEnrollment => ({
  id: "m1", kind: "TRIAL", status: "NEW", cancelledBy: null, productId: "p1", classId: null, courseName: "Conversação", classText: "",
  studentName: "Ana Exemplo", guardianName: "", customerPhone: "18990000000", note: "", monthly: null, enrollFee: null, material: null, lessonsMonth: null, lessonMin: 60,
  professionalName: null, availability: [], perWeek: null, availabilityNote: "", askedAt: null, offersAt: null, holdUntil: null, lessons: null, reply: "", answeredAt: null,
  createdAt: "2026-12-28T12:00:00.000Z", updatedAt: "2026-12-28T12:00:00.000Z", ...o,
});
const uso = (o: Partial<NonNullable<NonNullable<BoardEnrollment["lessons"]>["trial"]>> = {}, more = {}) => ({ trial: { total: 6, done: 0, booked: 0, missed: 0, left: 6, ...o }, toBook: 6, text: "", next: null, until: null, ...more });

describe("regras prontas", () => {
  it("o padrão é o Normal, e mexer num limite vira do seu jeito", () => {
    expect(presetOf(DEFAULT_RULES)).toBe("NORMAL");
    expect(presetOf({ ...DEFAULT_RULES, perWeek: 3 })).toBe("CUSTOM");
  });
  it("trocar de modelo não mexe na antecedência nem no piloto", () => {
    const mine = { ...DEFAULT_RULES, leadHours: 48, pilot: { ...DEFAULT_RULES.pilot, invite: false } };
    for (const p of PRESETS) {
      const r = withPreset(mine, p.id);
      expect(presetOf(r)).toBe(p.id);
      expect(r).toMatchObject({ leadHours: 48, pilot: { invite: false } });
      expect(lessonRulesError(r)).toBeNull();
    }
  });
  it("cada toque no contador dá um valor que o servidor aceita, da ponta ao outro lado", () => {
    for (const key of Object.keys(LIMIT_RANGE) as (keyof LessonLimits)[]) {
      const { min, max, off } = LIMIT_RANGE[key];
      let v: number | null = min;
      const seen: (number | null)[] = [v];
      for (let i = 0; i < 300; i++) {
        const next: number | null | undefined = step(key, v, 1);
        if (next === undefined) break;
        seen.push((v = next));
        expect(lessonRulesError({ [key]: v })).toBeNull();
      }
      expect(seen).toContain(max);
      expect(seen.at(-1)).toBe(off ? null : max);
      expect(step(key, min, -1)).toBeUndefined();
      expect(step(key, seen.at(-1)!, 1)).toBeUndefined();
    }
  });
  it("sem limite, o menos volta para um número que faz sentido", () => {
    expect(step("trialsPerWeek", null, -1)).toBe(20);
    expect(step("gapMin", 12, 1)).toBe(15);
    expect(step("gapMin", 12, -1)).toBe(10);
  });
  it("textos dos contadores e da linha curta", () => {
    expect([limitText("perWeek", null), limitText("perWeek", 2), limitText("restDays", 0), limitText("restDays", 1), limitText("gapMin", 15), limitText("leadHours", 12), limitText("leadHours", 48), limitText("leadHours", 0), limitText("daysAhead", 30)]).toEqual(["Sem limite", "2", "Nenhum", "1 dia", "15 min", "12 h", "2 dias", "Na hora", "30 dias"]);
    expect(shortRules(DEFAULT_RULES)).toBe("2 por semana · 1 por dia");
    expect(shortRules({ ...DEFAULT_RULES, perWeek: null, perDay: null, gapMin: 15 })).toBe("Sem limite por aluno · 15 min entre aulas");
  });
});

describe("ocupado toda semana", () => {
  const item = (o: Partial<WeeklyItem> = {}): WeeklyItem => ({ id: "w1", days: [2, 4], start: 1140, end: 1200, proId: "a", proName: "Bia", startsOn: null, endsOn: null, note: "Particular", text: "Ter e qui, 19:00 às 20:00", ...o });
  it("diz o que falta, e o salvo volta igual", () => {
    const r = checkWeekly(emptyWeekly());
    expect(r.ok ? {} : r.errors).toHaveProperty("days");
    const back = checkWeekly(readWeekly(item({ endsOn: "2027-06-30" })));
    expect(back).toEqual({ ok: true, input: { id: "w1", days: [2, 4], start: 1140, end: 1200, proId: "a", startsOn: null, endsOn: "2027-06-30", note: "Particular" } });
    const wrong = checkWeekly({ ...readWeekly(item()), start: "20:00", end: "19:00" });
    expect(wrong.ok ? {} : wrong.errors).toHaveProperty("end");
    const dates = checkWeekly({ ...readWeekly(item()), startsOn: "2027-02-01", endsOn: "2027-01-01" });
    expect(dates.ok ? {} : dates.errors).toHaveProperty("endsOn");
  });
  const turma = { id: "t1", name: "Kids", course: "Inglês", days: [1, 3], start: 840, end: 900, teacher: "bia", when: "" };
  const pros = [{ id: "a", name: "Bia", days: [1] }, { id: "b", name: "Leo", days: [1] }];
  it("a grade começa na segunda e junta horário fixo e turma", () => {
    const g = weekGrid([item()], [turma], pros, null, []);
    expect(g.days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(g.days.map((d) => d.blocks.map((b) => b.item.id))).toEqual([["t1"], ["w1"], ["t1"], ["w1"], [], [], []]);
    expect([g.from, g.to]).toEqual([840, 1200]);
  });
  it("por professor: o da escola toda aparece para todos; o de outro, não", () => {
    const list = [item(), item({ id: "w2", proId: null, proName: null, days: [6] })];
    const ids = (pro: string) => weekGrid(list, [turma], pros, pro, []).days.flatMap((d) => d.blocks.map((b) => b.item.id));
    expect(ids("b")).toEqual(["w2"]);
    expect(ids("a")).toEqual(["t1", "w1", "t1", "w1", "w2"]);
  });
});

describe("o que a matrícula pede da escola", () => {
  it("pedido sem aula marcada abre com a sugestão; com aula marcada, só confirma", () => {
    expect(needsPlan(matricula({ lessons: uso() }))).toBe(true);
    expect(needsPlan(matricula({ lessons: uso({ booked: 6, left: 0 }, { toBook: 0 }) }))).toBe(false);
    expect(needsPlan(matricula({ status: "CONFIRMED", lessons: uso({ booked: 2, left: 4 }, { toBook: 4 }) }))).toBe(false);
    expect(needsPlan(matricula({ status: "CONFIRMED", askedAt: "2026-12-28T12:00:00.000Z", lessons: uso({ booked: 2, left: 4 }, { toBook: 4 }) }))).toBe(true);
    expect(needsPlan(matricula({ status: "WAITLIST", lessons: uso() }))).toBe(false);
    expect(needsPlan(matricula())).toBe(false);
  });
  it("progresso e fim das experimentais", () => {
    expect(trialText(uso({ done: 2, booked: 1, left: 3 }).trial)).toBe("2 de 6 aulas");
    const fim = matricula({ status: "CONFIRMED", lessons: uso({ done: 5, missed: 1, left: 0 }, { toBook: 0 }) });
    expect(trialOver(fim)).toBe(true);
    expect(trialOver({ ...fim, lessons: uso({ done: 5, booked: 1, left: 0 }, { toBook: 0 }) })).toBe(false);
    expect(trialOver({ ...fim, status: "DONE" })).toBe(false);
    // o prazo acabou com aula sobrando; e a que ainda pode marcar não terminou
    expect(trialOver({ ...fim, lessons: uso({ done: 1, left: 5 }, { toBook: 0, until: "2026-12-01" }) })).toBe(true);
    expect(trialOver({ ...fim, lessons: uso({ done: 1, left: 5 }, { toBook: 5 }) })).toBe(false);
  });
  it("quando o aluno pode", () => {
    expect(wishText(matricula({ availability: [{ day: 2, start: 1080, end: 1380 }, { day: 4, start: 1080, end: 1380 }], perWeek: 2 }))).toBe("Ter e qui à noite · 2 por semana");
    expect(wishText(matricula())).toBe("");
  });
  it("botão de confirmar", () => {
    expect([confirmText(6, 6), confirmText(4, 6), confirmText(1, 1), confirmText(1, 6)]).toEqual(["Confirmar as 6", "Confirmar 4 de 6", "Confirmar a aula", "Confirmar 1 de 6"]);
    // pacote do mês: o total muda todo mês, então diz só quantas vão agora
    expect([confirmText(5, 10, false), confirmText(1, 8, false), confirmText(8, 8, false)]).toEqual(["Confirmar 5 aulas", "Confirmar 1 aula", "Confirmar as 8"]);
  });
  it("horário mais perto do que ficou ocupado", () => {
    const days = [
      { day: "2027-01-05", times: ["08:00", "16:30", "20:00"] },
      { day: "2027-01-06", times: ["18:00"] },
    ];
    expect(nearestTime(days, "2027-01-05|18:00")).toBe("2027-01-05|16:30");
    expect(nearestTime(days.slice(1), "2027-01-05|18:00")).toBe("2027-01-06|18:00");
    // virada de ano, para os dois lados
    expect(nearestTime([{ day: "2026-12-31", times: ["18:00"] }, { day: "2027-01-04", times: ["18:00"] }], "2027-01-01|18:00")).toBe("2026-12-31|18:00");
    expect(nearestTime([], "2027-01-05|18:00")).toBeNull();
  });
  it("trocar uma aula mantém a ordem e não repete horário", () => {
    const a = { slot: "2027-01-05|19:00", minutes: 60, professionalId: "a", professionalName: "Bia" };
    const b = { ...a, slot: "2027-01-07|19:00" };
    const c = { ...a, slot: "2027-01-08|09:00" };
    expect(replaceChoice([a, b], a.slot, c).map((x) => x.slot)).toEqual([b.slot, c.slot]);
    expect(replaceChoice([a, b], a.slot, b).map((x) => x.slot)).toEqual([b.slot]);
    expect(replaceChoice([a, b], null, c).map((x) => x.slot)).toEqual([a.slot, b.slot, c.slot]);
    expect(replaceChoice([a, b], a.slot, null).map((x) => x.slot)).toEqual([b.slot]);
  });
  it("quem já pediu a matrícula do curso não recebe outro convite; a irmã no mesmo telefone, sim", () => {
    const ana = matricula({ id: "x", status: "CONFIRMED", productId: "p1", studentName: "Ana Exemplo", customerPhone: "18990000000" });
    const pedido = (o: object) => matricula({ id: "y", kind: "ENROLL", status: "NEW", productId: "p1", studentName: "ana exemplo", customerPhone: "1890000000", ...o });
    expect(alreadyEnrolling(ana, [ana, pedido({})])).toBe(true);
    for (const o of [{ studentName: "Lia Exemplo" }, { productId: "p2" }, { status: "DECLINED" }, { kind: "TRIAL" }, { customerPhone: "18911112222" }]) expect(alreadyEnrolling(ana, [ana, pedido(o)])).toBe(false);
  });
  it("na fila, quem deixou a vez passar vem depois dos outros", () => {
    const w = (id: string, min: number, holdMissedAt: string | null = null) => matricula({ id, kind: "ENROLL", status: "WAITLIST", classId: "t1", createdAt: `2026-12-28T12:0${min}:00.000Z`, holdMissedAt });
    expect([...queuePlaces([w("a", 1, "2026-12-30T12:00:00.000Z"), w("b", 2), w("c", 3)])]).toEqual([["b", 1], ["c", 2], ["a", 3]]);
  });
  it("vaga guardada no relógio da loja", () => {
    const now = Date.parse("2026-12-30T15:00:00.000Z");
    expect(holdText("2026-12-31T22:00:00.000Z", now, "America/Sao_Paulo")).toBe("Vaga guardada até amanhã, 19:00");
    expect(holdText("2027-01-02T02:30:00.000Z", now, "America/Campo_Grande")).toBe("Vaga guardada até sex 01/01, 22:30");
    expect(holdText("2026-12-29T22:00:00.000Z", now, "America/Sao_Paulo")).toBe("");
    expect(holdText(null, now, "America/Sao_Paulo")).toBe("");
  });
  it("convite depois da última experimental: responsável, curso e turmas com vaga", () => {
    const m = endedMessage(matricula({ guardianName: "Cátia Exemplo" }), { storeName: "Escola Exemplo", link: "https://exemplo.test/loja/x?produto=p1", classes: ["Básico 1 · Ter e qui, 19:00 às 20:00"] });
    expect(m).toContain("Oi, Cátia! Aqui é Escola Exemplo.");
    expect(m).toContain("Ana");
    expect(m).toContain("Básico 1");
    expect(m).toContain("https://exemplo.test/loja/x?produto=p1");
  });
  it("alunos juntos pela turma, com o horário de agora, mesmo quando o texto antigo é outro", () => {
    const k = { id: "t1", name: "Básico 1", when: "Seg, 18:00 às 19:00", teacher: "Bia", seats: 6, taken: 2, waiting: 1, course: "Inglês", productId: "p1", open: true } as unknown as PanelClass & { course: string; productId: string };
    const aluno = (id: string, classText: string) => matricula({ id, kind: "ENROLL", status: "CONFIRMED", classId: "t1", courseName: "Inglês", classText });
    const g = studentGroups([aluno("1", "Básico 1 · Ter, 19:00 às 20:00"), aluno("2", "Básico 1 · Seg, 18:00 às 19:00")], "", [k]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ title: "Inglês", when: "Básico 1 · Seg, 18:00 às 19:00 · Bia", seats: "2 de 6 vagas" });
  });
});
