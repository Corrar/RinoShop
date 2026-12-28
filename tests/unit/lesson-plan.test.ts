import { describe, expect, it } from "vitest";
import { openIntervals, type Busy } from "@/lib/booking";
import { addDays, diffDays, weekdayOf } from "@/lib/calendar-grid";
import { openTimes, planClassLessons, planLessons, planText, resolveChoice, withChoices, type PlanInput, type PlannedLesson } from "@/lib/lesson-plan";
import { availabilityFits, DEFAULT_RULES, lessonIssues, weekStart, type Availability, type LessonAt, type LessonLimits } from "@/lib/lesson-rules";
import { minutesNow, slotDay } from "@/lib/preferred-slot";

const BIA = { id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] };
const LEO = { id: "leo", name: "Leo", days: [2, 4, 6] };
const HOURS = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "12:00"], ["13:30", "21:00"]]])));
const NOW = new Date("2026-12-28T10:00:00-03:00"); // segunda
const input = (o: Partial<PlanInput> = {}): PlanInput => ({ now: NOW, tz: "America/Sao_Paulo", openingHours: HOURS, pros: [BIA, LEO], limits: DEFAULT_RULES, busy: [], own: [], lessons: [], minutes: 60, trial: true, pack: { id: "", trialDays: 30, perMonth: null }, count: 6, step: 30, availability: [], ...o });
const night = (...days: number[]): Availability[] => days.map((day) => ({ day, start: 1140, end: 1260 }));
const slots = (o: Partial<PlanInput> = {}) => planLessons(input(o)).lessons.map((l) => l.slot);
const at = (slot: string, o: Partial<LessonAt> = {}): LessonAt => {
  const [day, time] = slot.split("|");
  const start = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return { id: `x-${slot}`, enrollmentId: "e1", day, start, end: start + 60, pros: ["bia"], trial: true, mine: true, ...o };
};

describe("montar as aulas", () => {
  it("6 aulas: ter e qui às 19:00 com a mesma professora, virando o ano", () => {
    const p = planLessons(input({ availability: night(2, 4) }));
    expect(p.lessons).toEqual(
      ["2026-12-29", "2026-12-31", "2027-01-05", "2027-01-07", "2027-01-12", "2027-01-14"].map((day) => ({ slot: `${day}|19:00`, minutes: 60, professionalId: "bia", professionalName: "Bia" })),
    );
    expect(p).toMatchObject({ text: "Ter e qui, 19:00", skipped: [], short: null });
  });
  it("sem preferência: duas por semana, espalhadas, no mesmo horário", () => {
    const s = slots();
    expect(s).toHaveLength(6);
    expect(new Set(s.map((x) => x.slice(11))).size).toBe(1);
    const days = s.map((x) => x.slice(0, 10));
    for (let i = 1; i < 6; i++) expect(diffDays(days[i - 1], days[i])).toBeGreaterThanOrEqual(3);
  });
  it("feriado bloqueado: aquela aula vai para outro dia que o aluno pode, e o motivo aparece", () => {
    const busy: Busy[] = [{ day: "2026-12-31", start: 0, end: 1440, pro: null }];
    const p = planLessons(input({ availability: night(2, 4, 5), busy }));
    expect(p.lessons).toHaveLength(6);
    expect(p.lessons.map((l) => l.slot)).not.toContain("2026-12-31|19:00");
    const only = planLessons(input({ availability: night(2, 4), busy }));
    expect(only.lessons.map((l) => l.slot.slice(0, 10))).toEqual(["2026-12-29", "2027-01-05", "2027-01-07", "2027-01-12", "2027-01-14", "2027-01-19"]);
    expect(only.skipped).toEqual([{ slot: "2026-12-31|19:00", text: "Bia já tem compromisso nesse horário." }]);
  });
  it("professora ocupada num dia: prefere quem consegue dar todas; senão, o mesmo horário com outro", () => {
    const bia = { day: "2027-01-05", start: 1140, end: 1200, pro: "bia" };
    const hour = night(2, 4).map((a) => ({ ...a, end: 1200 }));
    expect(planLessons(input({ availability: hour, busy: [bia], count: 4 })).lessons.map((l) => l.professionalId)).toEqual(["leo", "leo", "leo", "leo"]);
    const p = planLessons(input({ availability: hour, busy: [bia, { ...bia, day: "2027-01-07", pro: "leo" }], count: 4 }));
    expect(p.lessons.map((l) => l.professionalId)).toEqual(["bia", "bia", "leo", "bia"]);
    expect(p.skipped).toEqual([{ slot: "2027-01-05|19:00", text: "Bia já tem compromisso nesse horário." }]);
  });
  it("cada dia com a sua hora: segunda à noite e sábado de manhã", () => {
    const p = planLessons(input({ availability: [{ day: 1, start: 1140, end: 1200 }, { day: 6, start: 540, end: 600 }], count: 4 }));
    expect(p.text).toBe("Seg, 19:00 · Sáb, 09:00");
    expect(p.lessons.map((l) => l.professionalId)).toEqual(["leo", "bia", "leo", "bia"]);
  });
  it("continua no costume do aluno: já faz terça às 15:00 com o Leo", () => {
    const lessons = [at("2026-12-29|15:00", { pros: ["leo"] })];
    const s = planLessons(input({ lessons, pack: { id: "e1", trialDays: 60, perMonth: null }, count: 2, perWeek: 1 }));
    expect(s.lessons.map((l) => [l.slot, l.professionalId])).toEqual([["2027-01-05|15:00", "leo"], ["2027-01-12|15:00", "leo"]]);
  });
  it("aperta o passo só quando o prazo pede, e diz o que faltou", () => {
    const pack = { id: "", trialDays: 7, perMonth: null };
    const p = planLessons(input({ pack }));
    expect(p.lessons).toHaveLength(4);
    expect(p.short).toEqual({ missing: 2, code: "deadline", text: "Só cabem 4 das 6 no prazo de 7 dias." });
    expect(planLessons(input({ pack, limits: { ...DEFAULT_RULES, perWeek: null } })).lessons).toHaveLength(6);
    // sem prazo, folgado: continua em 2 por semana mesmo sem limite
    const calm = slots({ limits: { ...DEFAULT_RULES, perWeek: null } });
    expect(calm.filter((s) => weekStart(s.slice(0, 10)) === "2027-01-04")).toHaveLength(2);
  });
  it("motivos quando não cabe", () => {
    expect(planLessons(input({ availability: [{ day: 0, start: 480, end: 720 }] })).short).toEqual({ missing: 6, code: "none", text: "Nenhum horário livre nos dias que o aluno pode." });
    expect(planLessons(input({ openingHours: "{}" })).short).toEqual({ missing: 6, code: "none", text: "Nenhum horário livre na agenda." });
    expect(planLessons(input({ count: 12, pack: null })).short).toMatchObject({ missing: 2, code: "perWeek", text: "Com até 2 por semana, só cabem 10 das 12 em 30 dias." });
    expect(planLessons(input({ availability: night(2) })).short).toMatchObject({ missing: 1, code: "availability", text: "Só cabem 5 das 6 nos dias que o aluno pode." });
    expect(planLessons(input({ count: 12, pack: null, limits: { ...DEFAULT_RULES, perWeek: null, daysAhead: 7 } })).short).toMatchObject({ code: "ahead", text: "Só cabem 6 das 12 nos próximos 7 dias." });
    expect(planLessons(input({ count: 0 }))).toEqual({ lessons: [], text: "", skipped: [], short: null });
  });
  it("o mês do pacote: cheio em dezembro, começa em janeiro", () => {
    const lessons = [at("2026-12-01|10:00"), at("2026-12-08|10:00")];
    const s = slots({ trial: false, lessons, pack: { id: "e1", trialDays: null, perMonth: 2 }, count: 3 });
    expect(s).toHaveLength(2);
    expect(s.every((x) => x.startsWith("2027-01"))).toBe(true);
  });
  it("professor pedido, dia de começo e horário recusado", () => {
    expect(planLessons(input({ pro: "leo" })).lessons.every((l) => l.professionalId === "leo")).toBe(true);
    expect(slots({ from: "2027-01-10" })[0] >= "2027-01-10").toBe(true);
    expect(slots({ availability: night(2, 4), avoid: ["2026-12-29|19:00"] })).not.toContain("2026-12-29|19:00");
  });
  it("escola sem professores cadastrados", () => {
    const p = planLessons(input({ pros: [], count: 1, availability: night(3) }));
    expect(p.lessons).toEqual([{ slot: "2026-12-30|19:00", minutes: 60, professionalId: null, professionalName: null }]);
    expect(p.text).toBe("Qua, 19:00");
  });
  it("texto das aulas", () => {
    const l = (slot: string): PlannedLesson => ({ slot, minutes: 60, professionalId: null, professionalName: null });
    expect(planText([])).toBe("");
    expect(planText([l("2026-12-29|19:00"), l("2026-12-31|19:00"), l("2027-01-01|08:00"), l("2027-01-02|09:00")])).toBe("Dias e horários variados");
  });
  it("trocar uma: só os horários em que ela cabe junto das outras", () => {
    const keep = [{ slot: "2026-12-29|19:00", professionalId: "bia" }, { slot: "2027-01-05|19:00", professionalId: "bia" }];
    const days = openTimes(input({ availability: night(2, 4), limits: { ...DEFAULT_RULES, daysAhead: 14 } }), keep);
    expect(days).toEqual([
      { day: "2026-12-31", label: "Qui 31/12", times: ["19:00", "19:30", "20:00"] },
      { day: "2027-01-07", label: "Qui 07/01", times: ["19:00", "19:30", "20:00"] },
    ]);
    expect(openTimes(input({ limits: { ...DEFAULT_RULES, leadHours: 0 } }))[0].label).toBe("Hoje");
  });
  it("quem dá a aula: o pedido, ou o primeiro que pode", () => {
    const busy: Busy[] = [{ day: "2026-12-29", start: 1140, end: 1200, pro: "bia" }];
    const c = input({ busy });
    const slot = "2026-12-29|19:00";
    expect(resolveChoice(c, { slot, professionalId: null })).toEqual({ want: { day: "2026-12-29", start: 1140, pro: "leo" }, issues: [] });
    expect(resolveChoice(c, { slot, professionalId: "bia" }).issues.map((i) => i.code)).toEqual(["taken"]);
    expect(resolveChoice(withChoices(c, [{ slot: "2026-12-29|10:00", professionalId: "leo" }]), { slot, professionalId: null }).issues.map((i) => i.code)).toEqual(["perDay"]);
    expect(resolveChoice(input({ pros: [], busy }), { slot, professionalId: null })).toMatchObject({ want: { pro: null }, issues: [{ code: "taken" }] });
  });
  it("experimental na turma: as próximas aulas dela, dentro do prazo", () => {
    const s = ["2026-12-29|19:00", "2026-12-31|19:00", "2027-01-05|19:00", "2027-01-07|19:00"];
    expect(planClassLessons(s, 3, null)).toEqual(s.slice(0, 3));
    expect(planClassLessons(s, 4, 7)).toEqual(s.slice(0, 3));
  });
});

/** sorteio repetível, para o teste falhar sempre no mesmo caso */
function dice(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return { int, pick: <T,>(list: readonly T[]) => list[int(0, list.length - 1)], some: (chance: number) => next() < chance };
}

function randomCase(seed: number): PlanInput {
  const d = dice(seed);
  const now = new Date(Date.UTC(2026, 11, d.int(1, 31), d.int(0, 23), d.int(0, 59)));
  const tz = d.pick(["America/Sao_Paulo", "America/Campo_Grande"] as const);
  const today = slotDay(now, 0, tz);
  const pros = [BIA, LEO, { id: "eva", name: "Eva", days: [0, 3, 6] }].slice(0, d.int(0, 3));
  const who = () => (pros.length && d.some(0.8) ? d.pick(pros).id : null);
  const span = () => {
    const start = d.int(14, 38) * 30;
    return { start, end: start + d.int(1, 8) * 30 };
  };
  const limits: LessonLimits = {
    perWeek: d.some(0.2) ? null : d.int(1, 4), perDay: d.some(0.2) ? null : d.int(1, 2), restDays: d.pick([0, 0, 1, 2]), gapMin: d.pick([0, 0, 10, 30]),
    proPerDay: d.some(0.6) ? null : d.int(1, 3), trialsPerWeek: d.some(0.6) ? null : d.int(1, 6), leadHours: d.pick([0, 12, 48]), daysAhead: d.pick([7, 14, 30, 60]),
  };
  const lessons: LessonAt[] = Array.from({ length: d.int(0, 12) }, (_, i) => {
    const { start } = span();
    const mine = d.some(0.25);
    return { id: `l${i}`, enrollmentId: mine ? "e1" : "e2", day: addDays(today, d.int(-5, 30)), start, end: start + 60, pros: [who()], trial: d.some(0.6), mine };
  });
  const busy: Busy[] = [
    ...Array.from({ length: d.int(0, 40) }, () => ({ day: addDays(today, d.int(0, 40)), ...span(), pro: who() })),
    ...lessons.map((l) => ({ day: l.day, start: l.start, end: l.end, pro: l.pros[0] })),
  ];
  return {
    now, tz, pros, limits, busy, lessons,
    openingHours: d.some(0.1) ? JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((x) => [x, [["18:00", "02:00"]]]))) : HOURS,
    own: d.some(0.3) ? [{ day: addDays(today, d.int(0, 10)), ...span() }] : [],
    minutes: d.pick([30, 45, 60, 90]), trial: d.some(0.7),
    pack: d.some(0.2) ? null : { id: d.pick(["e1", ""]), trialDays: d.pick([null, 7, 15, 30]), perMonth: d.some(0.3) ? d.int(1, 6) : null },
    count: d.int(1, 12), step: d.pick([15, 30, 60]),
    availability: d.some(0.4) ? [] : Array.from({ length: d.int(1, 6) }, () => ({ day: d.int(0, 6), ...span() })),
    perWeek: d.some(0.6) ? null : d.int(1, 4), pro: pros.length && d.some(0.2) ? d.pick(pros).id : null,
  };
}

describe("propriedades (200 agendas sorteadas)", () => {
  const cases = Array.from({ length: 200 }, (_, i) => ({ seed: i + 1, c: randomCase(i + 1) }));
  it("cada aula passa na conferência com todas as outras juntas: limite, sobreposição, funcionamento, folga, prazo", () => {
    let booked = 0;
    for (const { seed, c } of cases) {
      const p = planLessons(c);
      const all: LessonAt[] = p.lessons.map((l, i) => {
        const [day, time] = l.slot.split("|");
        const start = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
        return { id: `p${i}`, enrollmentId: c.pack?.id ?? "", day, start, end: start + c.minutes, pros: [l.professionalId], trial: c.trial, mine: true };
      });
      booked += all.length;
      for (const l of all) {
        const rest = all.filter((x) => x !== l);
        const issues = lessonIssues({ day: l.day, start: l.start, pro: l.pros[0] }, { ...c, lessons: [...c.lessons, ...rest] });
        expect(issues, `caso ${seed} ${l.day} ${l.start}`).toEqual([]);
        // sem usar a própria conferência
        expect(availabilityFits(c.availability ?? [], l.day, l.start, c.minutes), `caso ${seed}`).toBe(true);
        expect(openIntervals(c.openingHours, weekdayOf(l.day)).some(([a, b]) => a <= l.start && l.end <= b), `caso ${seed}`).toBe(true);
        expect(c.busy.some((b) => b.day === l.day && b.start < l.end && l.start < b.end && (b.pro === null || l.pros[0] === null || b.pro === l.pros[0])), `caso ${seed}`).toBe(false);
        expect(diffDays(slotDay(c.now, 0, c.tz), l.day) * 1440 + l.start - minutesNow(c.now, c.tz)).toBeGreaterThanOrEqual(c.limits.leadHours * 60);
        if (c.pro) expect(l.pros[0]).toBe(c.pro);
        if (c.perWeek) expect(all.filter((x) => weekStart(x.day) === weekStart(l.day)).length).toBeLessThanOrEqual(c.perWeek);
      }
      expect(all.length + (p.short?.missing ?? 0), `caso ${seed}`).toBe(c.count);
      expect(p.lessons.map((l) => l.slot)).toEqual(p.lessons.map((l) => l.slot).sort());
    }
    expect(booked).toBeGreaterThan(400);
  });
  it("sem sorteio: a mesma entrada dá a mesma resposta, em qualquer ordem dos ocupados", () => {
    for (const { c } of cases.slice(0, 40)) {
      const p = planLessons(c);
      expect(planLessons(c)).toEqual(p);
      expect(planLessons({ ...c, busy: [...c.busy].reverse(), lessons: [...c.lessons].reverse() })).toEqual(p);
    }
  });
  it("não desiste cedo: cabe tanto quanto a busca completa em agendas pequenas", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const d = dice(seed);
      const base = input({ limits: { ...DEFAULT_RULES, perWeek: d.int(1, 3), restDays: d.int(0, 2), leadHours: 0, daysAhead: 14 }, pros: [], count: d.int(2, 6), pack: { id: "", trialDays: d.pick([null, 7]), perMonth: d.pick([null, 3]) } });
      const open = Array.from({ length: d.int(2, 9) }, () => d.int(1, 14)).filter((x, i, a) => a.indexOf(x) === i).map((i) => addDays("2026-12-28", i)).filter((day) => weekdayOf(day) !== 0).sort();
      // só um horário por dia aberto
      const busy = Array.from({ length: 15 }, (_, i) => addDays("2026-12-28", i)).flatMap((day) => (open.includes(day) ? [{ day, start: 0, end: 600, pro: null }, { day, start: 660, end: 1440, pro: null }] : [{ day, start: 0, end: 1440, pro: null }]));
      let best = 0;
      for (let mask = 0; mask < 1 << open.length; mask++) {
        const days = open.filter((_, i) => mask & (1 << i));
        if (days.length <= best || days.length > base.count) continue;
        const ok = days.every((day) => !lessonIssues({ day, start: 600, pro: null }, { ...base, busy, lessons: days.filter((x) => x !== day).map((x) => at(`${x}|10:00`, { enrollmentId: "", pros: [null] })) }).length);
        if (ok) best = days.length;
      }
      expect(planLessons({ ...base, busy }).lessons.length, `caso ${seed}`).toBe(best);
    }
  });
  it("rápido no pior caso: 10 professores, 90 dias, 31 aulas", () => {
    const pros = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, days: [1, 2, 3, 4, 5, 6] }));
    const busy = Array.from({ length: 900 }, (_, i) => ({ day: addDays("2026-12-28", i % 90), start: 480 + ((i * 37) % 24) * 30, end: 540 + ((i * 37) % 24) * 30, pro: `p${i % 10}` }));
    const start = performance.now();
    expect(planLessons(input({ pros, busy, count: 31, step: 15, pack: null, limits: { ...DEFAULT_RULES, perWeek: null, daysAhead: 90 } })).lessons).toHaveLength(31);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
