/** Piloto automático da escola, a parte pura: prazo da vaga guardada, fim das experimentais, aula que muda com a turma e os textos. */
import { describe, expect, it } from "vitest";
import { classChangeText, holdDeadline, holdText, inviteText, moveSessions, trialOver, vacancies } from "@/lib/school-pilot";

const SP = "America/Sao_Paulo";
const MS = "America/Campo_Grande";
const at = (s: string) => new Date(s);

describe("prazo da vaga guardada", () => {
  it("conta as horas da escola", () => {
    expect(holdDeadline(at("2026-12-28T10:15:00-03:00"), 48, SP)).toEqual(at("2026-12-30T10:15:00-03:00"));
  });
  it("não acaba de madrugada: vai até as 9h da manhã da loja, também na virada do ano", () => {
    expect(holdDeadline(at("2026-12-30T23:30:00-03:00"), 24, SP)).toEqual(at("2027-01-01T09:00:00-03:00"));
    expect(holdDeadline(at("2026-12-28T02:00:00-04:00"), 24, MS)).toEqual(at("2026-12-29T09:00:00-04:00"));
    // 21h em SP são 20h em MS
    expect(holdDeadline(at("2026-12-28T21:00:00-03:00"), 24, MS)).toEqual(at("2026-12-29T21:00:00-03:00"));
  });
  it("diz o dia e a hora no relógio da loja", () => {
    expect(holdText(at("2026-12-30T10:15:00-04:00"), at("2026-12-28T10:15:00-04:00"), MS)).toBe("quarta, 30/12, às 10:15");
    expect(holdText(at("2026-12-29T09:00:00-03:00"), at("2026-12-28T10:15:00-03:00"), SP)).toBe("amanhã, às 09:00");
  });
});

describe("experimentais que terminaram", () => {
  const l = (slot: string, status: string) => ({ slot, status });
  const pack = { total: 2, missCounts: true, trialDays: 30 };
  it("só quando não resta nenhuma: marcada ou por marcar", () => {
    expect(trialOver([l("2026-12-01|10:00", "DONE")], pack, "2026-12-10")).toBe(false);
    expect(trialOver([l("2026-12-01|10:00", "DONE"), l("2026-12-08|10:00", "BOOKED")], pack, "2026-12-10")).toBe(false);
    expect(trialOver([l("2026-12-01|10:00", "DONE"), l("2026-12-08|10:00", "DONE")], pack, "2026-12-10")).toBe(true);
  });
  it("falta conta só se a escola quis; desmarcada nunca", () => {
    const missed = [l("2026-12-01|10:00", "DONE"), l("2026-12-08|10:00", "MISSED")];
    expect(trialOver(missed, pack, "2026-12-10")).toBe(true);
    expect(trialOver(missed, { ...pack, missCounts: false }, "2026-12-10")).toBe(false);
    expect(trialOver([l("2026-12-01|10:00", "DONE"), l("2026-12-08|10:00", "CANCELLED")], pack, "2026-12-10")).toBe(false);
  });
  it("o prazo passou: o que sobrou não volta. Quem nunca teve aula não terminou nada", () => {
    const one = [l("2026-12-01|10:00", "DONE")];
    expect(trialOver(one, pack, "2026-12-31")).toBe(false);
    expect(trialOver(one, pack, "2027-01-01")).toBe(true);
    expect(trialOver(one, { ...pack, trialDays: null }, "2027-12-01")).toBe(false);
    expect(trialOver([l("2026-12-01|10:00", "CANCELLED")], pack, "2027-12-01")).toBe(false);
  });
});

describe("a turma mudou de dia ou hora", () => {
  it("mudou só a hora: cada aula fica no mesmo dia", () => {
    const to = moveSessions([{ id: "a", slot: "2026-12-29|19:00" }, { id: "b", slot: "2026-12-31|19:00" }], ["2026-12-29|20:00", "2026-12-31|20:00", "2027-01-05|20:00"]);
    expect([...to]).toEqual([["a", "2026-12-29|20:00"], ["b", "2026-12-31|20:00"]]);
  });
  it("mudou o dia: a mais perto, sem repetir e sem trocar a ordem", () => {
    const to = moveSessions([{ id: "b", slot: "2026-12-31|19:00" }, { id: "a", slot: "2026-12-29|19:00" }], ["2026-12-30|19:00", "2027-01-01|19:00", "2027-01-06|19:00"]);
    expect([...to]).toEqual([["a", "2026-12-30|19:00"], ["b", "2027-01-01|19:00"]]);
    // uma aula por semana agora: a segunda vai para a semana seguinte
    expect([...moveSessions([{ id: "a", slot: "2026-12-29|19:00" }, { id: "b", slot: "2026-12-31|19:00" }], ["2026-12-30|19:00", "2027-01-06|19:00"]).values()]).toEqual(["2026-12-30|19:00", "2027-01-06|19:00"]);
  });
  it("sem aula nova que chegue, a que sobrou não ganha data inventada", () => {
    expect([...moveSessions([{ id: "a", slot: "2026-12-29|19:00" }, { id: "b", slot: "2026-12-31|19:00" }], ["2027-01-04|19:00"])]).toEqual([["a", "2027-01-04|19:00"]]);
    expect(moveSessions([{ id: "a", slot: "2026-12-29|19:00" }], []).size).toBe(0);
  });
  it("o aviso diz o antes e o depois, e o começo quando ele mudou", () => {
    const before = { when: "Ter e qui, 19:00 às 20:00", startsOn: null };
    expect(classChangeText(before, { when: "Qua e sex, 19:00 às 20:00", startsOn: null }, "2026-12-28")).toBe("Agora: Qua e sex, 19:00 às 20:00. Antes: Ter e qui, 19:00 às 20:00.");
    expect(classChangeText(before, { when: before.when, startsOn: "2027-02-01" }, "2026-12-28")).toBe("As aulas começam em 01/02.");
    // o primeiro dia que já passou não muda nada para ninguém
    expect(classChangeText(before, { when: before.when, startsOn: "2026-12-01" }, "2026-12-28")).toBeNull();
    expect(classChangeText(before, before, "2026-12-28")).toBeNull();
  });
});

describe("convite para a matrícula", () => {
  const k = (id: string, when: string, seatsLeft: number, open = true) => ({ id, name: id, when, seatsLeft, open });
  const classes = [k("a", "Seg, 08:00 às 09:00", 0), k("b", "Ter, 08:00 às 09:00", 3), k("c", "Qua, 08:00 às 09:00", 1), k("d", "Qui, 08:00 às 09:00", 2), k("e", "Sex, 08:00 às 09:00", 5, false), k("f", "Sábado, 08:00 às 09:00", 5)];
  it("mostra as turmas com vaga, a que a pessoa conheceu na frente", () => {
    expect(vacancies(classes, "c").map((c) => c.id)).toEqual(["c", "b", "d", "f"]);
    expect(inviteText({ format: "CLASS", lessonsMonth: null }, vacancies(classes, "c"))).toBe("Tem vaga: Qua, 08:00 às 09:00; Ter, 08:00 às 09:00; Qui, 08:00 às 09:00; +1.");
  });
  it("turmas cheias: convida para a espera; flexível: diz o pacote", () => {
    expect(inviteText({ format: "CLASS", lessonsMonth: null }, [])).toBe("As turmas estão cheias. Entre na lista de espera e avisamos quando abrir vaga.");
    expect(inviteText({ format: "FLEX", lessonsMonth: 8 }, [])).toBe("Continue com 8 aulas por mês, nos seus horários.");
    expect(inviteText({ format: "FLEX", lessonsMonth: 1 }, [])).toBe("Continue com 1 aula por mês, nos seus horários.");
  });
});
