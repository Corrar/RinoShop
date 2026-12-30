import { describe, expect, it } from "vitest";
import {
  bookedText, currentPlan, endsOn, endingText, endingPlan, nextDays, planLine, renewMessage, tally, type Consult, type PlanRow, type PlanView,
} from "@/lib/clients/plan-rules";

const plan = (over: Partial<PlanRow> = {}): PlanRow => ({ id: "p1", orderId: null, name: "Acompanhamento", months: 3, visits: 3, startsOn: "2026-12-30", endsOn: "2027-03-30", ...over });
const did = (day: string, orderId?: string): Consult => ({ day, done: true, orderId });
const will = (day: string): Consult => ({ day, done: false });
const view = (over: Partial<PlanView> = {}): PlanView => ({ ...plan(), done: 1, booked: 0, left: 2, days: ["2026-12-30"], ...over });

describe("fim do acompanhamento", () => {
  it.each([
    ["2027-01-31", 1, "2027-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-12-30", 3, "2027-03-30"],
    ["2027-08-31", 6, "2028-02-29"],
    ["2028-02-29", 12, "2029-02-28"],
  ])("%s + %i = %s", (from, months, end) => expect(endsOn(from, months)).toBe(end));
});

describe("contar as consultas", () => {
  it("feitas e marcadas dentro do período, com o primeiro e o último dia", () => {
    const [p] = tally([plan({ visits: 5 })], [did("2026-12-29"), did("2026-12-30"), will("2027-02-10"), will("2027-03-30"), will("2027-03-31")]);
    expect(p).toMatchObject({ done: 1, booked: 2, left: 2, days: ["2026-12-30", "2027-02-10", "2027-03-30"] });
  });
  it("a consulta do próprio pedido conta mesmo adiantada para antes do começo", () => {
    expect(tally([plan({ orderId: "o1" })], [did("2026-12-28", "o1")])[0]).toMatchObject({ done: 1, left: 2 });
  });
  it("a mais não conta, e sem número combinado não sobra nem falta", () => {
    const all = [did("2027-01-01"), did("2027-01-02")];
    expect(tally([plan({ visits: 1 })], all)[0]).toMatchObject({ done: 1, left: 0 });
    expect(tally([plan({ visits: null })], all)[0]).toMatchObject({ done: 2, left: null });
  });
  it("dois acompanhamentos no mesmo dia: cada consulta conta num só", () => {
    const first = plan({ visits: 2 });
    const next = plan({ id: "p2", orderId: "o2", startsOn: "2027-03-20", endsOn: "2027-06-20" });
    const [a, b] = tally([next, first], [did("2026-12-30"), did("2027-03-20", "o2"), will("2027-03-25"), will("2027-03-28")]);
    expect(a).toMatchObject({ id: "p1", done: 1, booked: 1, left: 0 });
    expect(b).toMatchObject({ id: "p2", done: 1, booked: 1, left: 1 });
  });
});

describe("qual vale hoje", () => {
  const today = "2027-02-01";
  it("o que ainda tem consulta; acabadas, o próximo; todos no fim, o último", () => {
    const a = view({ visits: 1, left: 0 });
    const b = view({ id: "p2", startsOn: "2027-03-31", endsOn: "2027-06-30", done: 0 });
    expect(currentPlan([view(), b], today)?.id).toBe("p1");
    expect(currentPlan([a, b], today)?.id).toBe("p2");
    // tudo marcado para a frente ainda é o de agora
    expect(currentPlan([view({ done: 1, booked: 2, left: 0 }), b], today)?.id).toBe("p1");
    expect(currentPlan([a], today)?.id).toBe("p1");
    expect(currentPlan([a], "2027-04-05")?.id).toBe("p1");
    expect(currentPlan([], today)).toBeNull();
  });
});

describe("dias certos das próximas", () => {
  const p = plan();
  it("uma por mês, sempre contando do começo", () => {
    expect(nextDays(p, ["2026-12-30"], "2026-12-30")).toEqual(["2027-01-30", "2027-02-28"]);
    expect(nextDays(plan({ startsOn: "2027-01-31", endsOn: "2027-04-30" }), ["2027-01-31"], "2027-01-31")).toEqual(["2027-02-28", "2027-03-31"]);
  });
  it("duas por mês, e um total que não divide certo", () => {
    expect(nextDays(plan({ visits: 6, startsOn: "2027-03-01", endsOn: "2027-06-01" }), ["2027-03-01"], "2027-03-01")).toEqual(["2027-03-16", "2027-04-01", "2027-04-16", "2027-05-01", "2027-05-16"]);
    expect(nextDays(plan({ visits: 2 }), ["2026-12-30"], "2026-12-30")).toEqual(["2027-02-13"]);
  });
  it("já marcada no meio: só falta a outra", () => {
    expect(nextDays(p, ["2026-12-30", "2027-03-02"], "2027-01-05")).toEqual(["2027-01-30"]);
  });
  it("atrasada: entra no maior espaço que sobrou até o fim", () => {
    expect(nextDays(p, ["2026-12-30"], "2027-02-20")).toEqual(["2027-02-28", "2027-03-15"]);
  });
  it("nenhuma ainda: a primeira é amanhã", () => {
    expect(nextDays(p, [], "2026-12-30")).toEqual(["2026-12-31", "2027-01-30", "2027-02-28"]);
  });
  it("sem espaço até o fim, devolve só o que cabe, sem repetir dia nem passar do fim", () => {
    const days = nextDays(p, ["2026-12-30"], "2027-03-29");
    expect(days).toEqual(["2027-03-30"]);
    expect(nextDays(p, [], "2027-03-30")).toEqual([]);
    expect(nextDays(p, ["2026-12-30"], "2027-04-02")).toEqual([]);
    expect(nextDays(plan({ visits: null }), [], "2026-12-30")).toEqual([]);
  });
  it("todo caso: dias novos, em ordem, dentro do período e nunca além do que falta", () => {
    for (const months of [1, 3, 6, 12])
      for (const each of [1, 2, 4, 12, 31])
        for (const today of ["2027-01-31", "2027-02-10", "2027-02-27"]) {
          const q = plan({ months, visits: months * each, startsOn: "2027-01-31", endsOn: endsOn("2027-01-31", months) });
          const used = ["2027-01-31", "2027-02-15"].filter((d) => d <= today || d === "2027-02-15");
          const days = nextDays(q, used, today);
          expect(new Set([...days, ...used]).size).toBe(days.length + used.length);
          expect([...days].sort()).toEqual(days);
          expect(days.every((d) => d > today && d <= q.endsOn)).toBe(true);
          expect(days.length).toBeLessThanOrEqual(Math.max(0, months * each - used.length));
        }
  });
});

describe("quem está acabando", () => {
  it.each([
    ["2027-03-22", view(), false],
    ["2027-03-23", view(), true],
    ["2027-03-30", view(), true],
    ["2027-04-29", view(), true],
    ["2027-04-30", view(), false],
    ["2027-01-10", view({ done: 3, left: 0 }), true],
    // as que faltam já estão marcadas: ninguém precisa ser chamado
    ["2027-01-10", view({ done: 1, booked: 2, left: 0 }), false],
    ["2027-01-10", view({ visits: null, left: null }), false],
  ])("%s %#", (today, v, yes) => expect(endingPlan([v], today)).toBe(yes ? v : null));
  it("quem já renovou não entra", () => {
    const next = view({ id: "p2", startsOn: "2027-03-31", endsOn: "2027-06-30", done: 0, left: 3 });
    expect(endingPlan([view(), next], "2027-03-28")).toBeNull();
    expect(endingPlan([view({ done: 3, left: 0 }), next], "2027-03-28")).toBeNull();
  });
  it("renovou antes da hora: o novo avisa quando acaba, mesmo com o antigo, já usado, indo mais longe", () => {
    const old = view({ done: 3, left: 0, endsOn: "2027-06-30" });
    const short = view({ id: "p2", months: 1, visits: 1, startsOn: "2027-03-10", endsOn: "2027-04-10", done: 0, booked: 1, left: 0 });
    expect(endingPlan([old, short], "2027-03-20")).toBeNull();
    expect(endingPlan([old, short], "2027-04-05")).toBe(short);
    const over = { ...short, done: 1, booked: 0 };
    expect(endingPlan([old, over], "2027-03-20")).toBe(over);
  });
});

describe("textos", () => {
  it("linha da ficha", () => {
    expect(planLine(view(), "2027-01-05")).toBe("Acompanhamento · 1 de 3 consultas · até 30/03");
    expect(planLine(view({ done: 1, booked: 1, left: 1 }), "2027-01-05")).toBe("Acompanhamento · 2 de 3 consultas · até 30/03");
    expect(planLine(view({ visits: 1, left: 0 }), "2027-01-05")).toBe("Acompanhamento · 1 de 1 consulta · até 30/03");
    expect(planLine(view({ visits: null, left: null }), "2027-01-05")).toBe("Acompanhamento · 1 consulta · até 30/03");
    expect(planLine(view(), "2027-04-05")).toBe("Acompanhamento · 1 de 3 consultas · acabou 30/03");
  });
  it("na fila", () => {
    expect(endingText(view(), "2027-03-25")).toBe("Acaba 30/03");
    expect(endingText(view(), "2027-03-30")).toBe("Acaba hoje");
    expect(endingText(view(), "2027-04-05")).toBe("Acabou 30/03");
  });
  it("a mensagem não diz do que se trata", () => {
    const v = view({ name: "Acompanhamento nutricional" });
    expect(renewMessage({ name: "Ana Lima", phone: "1" }, v, "2027-03-25", null)).toBe("Oi, Ana! Seu pacote vai até 30/03. Quer continuar?");
    expect(renewMessage({ name: "Rita", phone: "1", of: "Leo Prado" }, v, "2027-04-02", "https://x.test/loja")).toBe("Oi, Rita! O pacote de Leo foi até 30/03. Quer continuar? Escolha aqui: https://x.test/loja");
  });
  it("o que não coube é dito", () => {
    const b = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, slot: "2027-01-30|09:00", minutes: 30 }));
    expect(bookedText({ booked: b(2), missed: [], short: 0, far: 0, later: 0 })).toBe("2 consultas marcadas.");
    expect(bookedText({ booked: b(1), missed: ["2027-02-28"], short: 0, far: 0, later: 0 })).toBe("1 consulta marcada. Não achei horário livre perto de 28/02.");
    expect(bookedText({ booked: [], missed: ["2027-01-30", "2027-02-28"], short: 1, far: 0, later: 0 })).toBe("Não achei horário livre perto de 30/01 e 28/02. Falta 1 que não cabe até o fim.");
    expect(bookedText({ booked: b(12), missed: [], short: 0, far: 0, later: 3 })).toBe("12 consultas marcadas. Faltam 3: toque de novo para marcar.");
    expect(bookedText({ booked: [], missed: [], short: 0, far: 0, later: 0 })).toBe("Todas já estão marcadas.");
    expect(bookedText({ booked: b(10), missed: [], short: 0, far: 2, later: 0 })).toBe("10 consultas marcadas. Faltam 2 que ainda não dá para marcar: a agenda abre até 1 ano à frente.");
    expect(bookedText({ booked: [], missed: [], short: 0, far: 1, later: 0 })).toBe("Falta 1 que ainda não dá para marcar: a agenda abre até 1 ano à frente.");
  });
});
