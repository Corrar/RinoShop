import { describe, expect, it } from "vitest";
import { ageRuleText, classWhen, courseSessions, parseCourse, seatsText } from "@/lib/course";

describe("curso", () => {
  it("lê o que a escola cadastrou", () => {
    expect(parseCourse({ format: "CLASS", enrollFee: 5000, material: 18000, months: 12, trial: true })).toEqual({
      format: "CLASS", enrollFee: 5000, material: 18000, months: 12, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null,
    });
    expect(parseCourse({ format: "FLEX", lessonMin: 45, lessonsMonth: 8 })).toEqual({
      format: "FLEX", enrollFee: null, material: null, months: null, trial: false, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "SCHOOL", lessonMin: 45, lessonsMonth: 8,
    });
  });
  it("produto comum não é curso, e valor estranho some", () => {
    expect(parseCourse(null)).toBeNull();
    expect(parseCourse({ format: "OUTRO" })).toBeNull();
    expect(parseCourse({ format: "FLEX", enrollFee: -1, material: "x", months: 900, lessonMin: 7, lessonsMonth: 0 })).toEqual({
      format: "FLEX", enrollFee: null, material: null, months: null, trial: false, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: 4,
    });
  });
  it("experimentais: quantas, prazo, falta, onde e quem marca", () => {
    const c = { format: "CLASS", trial: true, trialLessons: 6, trialDays: 60, trialMissCounts: false, trialInClass: false, whoBooks: "STUDENT" };
    expect(parseCourse(c)).toMatchObject(c);
    expect(parseCourse({ ...c, trialDays: null })).toMatchObject({ trialDays: null });
    // no flexível a experimental é sempre individual
    expect(parseCourse({ ...c, format: "FLEX", trialInClass: true })).toMatchObject({ trialInClass: false });
    expect(parseCourse({ ...c, trialLessons: 13, trialDays: 8, trialMissCounts: 1, trialInClass: "x", whoBooks: "EU" })).toMatchObject({ trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL" });
  });
  it("escreve a turma e as vagas", () => {
    expect(classWhen({ days: [2, 4], start: 1140, end: 1230 })).toBe("Ter e qui, 19:00 às 20:30");
    expect(classWhen({ days: [6], start: 540, end: 600 })).toBe("Sábado, 09:00 às 10:00");
    expect(classWhen({ days: [1, 3, 5], start: 480, end: 540 })).toBe("Seg, qua e sex, 08:00 às 09:00");
    expect([seatsText(3), seatsText(1), seatsText(0), seatsText(9)]).toEqual(["Restam 3 vagas", "Última vaga", "Turma cheia", "Vagas abertas"]);
    expect(ageRuleText).toContain("responsável");
  });
  it("próximas aulas da turma para a experimental", () => {
    // 28/12/2026 é segunda
    const now = new Date("2026-12-28T12:00:00-03:00");
    const c = { days: [1, 2], start: 600, end: 660, startsOn: null };
    expect(courseSessions(c, now)).toEqual(["2026-12-29|10:00", "2027-01-04|10:00", "2027-01-05|10:00"]);
    expect(courseSessions({ ...c, startsOn: "2027-01-05" }, now)).toEqual(["2027-01-05|10:00"]);
    expect(courseSessions(c, now, undefined, 30)).toHaveLength(9);
  });
});
