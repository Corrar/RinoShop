/** Meus dias e horários: o que cada vaga pede, o que combina e como a semana vira frase. */
import { describe, expect, it } from "vitest";
import { cleanWeek, jobShifts, matchesWeek, shiftsOfDay, WEEK_CODES, weekText } from "@/lib/courier/week";
import { bannedIn } from "@/lib/courier/rules";

const SP = "America/Sao_Paulo" as const;
const job = (start: string, end: string) => ({ start, end });

describe("cleanWeek", () => {
  it("fica só com código que existe, sem repetir e na ordem da semana", () => {
    expect(cleanWeek(["6N", "1M", "6N", "9N", "x", 3, null, "0T"])).toEqual(["1M", "6N", "0T"]);
    expect(cleanWeek("1M")).toEqual([]);
    expect(WEEK_CODES).toHaveLength(21);
  });
});

describe("jobShifts", () => {
  // 09/01/2027 é sábado; 18h em São Paulo = 21h UTC
  it("a noite vai até de madrugada e continua no dia em que começou", () => {
    expect(jobShifts(job("2027-01-09T21:00:00Z", "2027-01-10T05:00:00Z"), SP)).toEqual(["6N"]);
  });
  it("quem começa depois da meia-noite está na noite do dia anterior", () => {
    expect(jobShifts(job("2027-01-10T03:30:00Z", "2027-01-10T07:00:00Z"), SP)).toEqual(["6N"]);
  });
  it("almoço das 11h às 15h é da tarde; das 10h às 14h é dos dois", () => {
    expect(jobShifts(job("2027-01-09T14:00:00Z", "2027-01-09T18:00:00Z"), SP)).toEqual(["6T"]);
    expect(jobShifts(job("2027-01-09T13:00:00Z", "2027-01-09T17:00:00Z"), SP)).toEqual(["6M", "6T"]);
  });
  it("usa o relógio da loja", () => {
    // 22h UTC: 19h em São Paulo, 18h em Campo Grande; 21h30 UTC: 18h30 e 17h30
    expect(jobShifts(job("2027-01-09T21:00:00Z", "2027-01-09T22:00:00Z"), SP)).toEqual(["6N"]);
    expect(jobShifts(job("2027-01-09T21:00:00Z", "2027-01-09T22:00:00Z"), "America/Campo_Grande")).toEqual(["6T"]);
  });
  it("todo horário cai em pelo menos um período", () => {
    for (let h = 0; h < 24; h++) for (const len of [1, 3, 5, 8, 12]) {
      const s = Date.UTC(2027, 0, 9, h);
      expect(jobShifts(job(new Date(s).toISOString(), new Date(s + len * 3_600_000).toISOString()), SP).length, `${h} ${len}`).toBeGreaterThan(0);
    }
  });
});

describe("matchesWeek", () => {
  const night = [job("2027-01-09T21:00:00Z", "2027-01-10T02:00:00Z")];
  it("sem nada marcado não diz que combina; com um dia dela marcado, combina", () => {
    expect(matchesWeek([], night, SP)).toBe(false);
    expect(matchesWeek(["6N"], night, SP)).toBe(true);
    expect(matchesWeek(["6M", "5N"], night, SP)).toBe(false);
  });
});

describe("weekText", () => {
  it("junta os dias que têm os mesmos períodos", () => {
    expect(weekText([])).toBe("");
    expect(weekText(["5N", "6N", "0N"])).toBe("sex a dom à noite");
    expect(weekText(["6N", "0N"])).toBe("sáb e dom à noite");
    expect(weekText(["1M", "3M", "5M"])).toBe("seg, qua e sex de manhã");
    expect(weekText(["1M", "2M", "3M", "4M", "5M", "6M", "6T", "6N"])).toBe("seg a sex de manhã; sáb o dia todo");
    expect(weekText(["2T", "2N"])).toBe("ter à tarde e à noite");
    expect(weekText(WEEK_CODES.filter((c) => c.endsWith("N")))).toBe("todos os dias à noite");
    expect(weekText(WEEK_CODES)).toBe("todos os dias, em qualquer horário");
  });
  it("não usa palavra proibida", () => expect(bannedIn(weekText(WEEK_CODES))).toEqual([]));
});

it("shiftsOfDay: os códigos do dia da loja", () => {
  expect(shiftsOfDay("2027-01-09")).toEqual(["6M", "6T", "6N"]);
});
