import { describe, expect, it } from "vitest";
import { availability, hasAgenda, parseAgenda, slotRefusal } from "@/lib/service-agenda";

// quarta-feira, 16/12/2026; o sábado seguinte é 19/12
const now = new Date("2026-12-16T12:00:00-03:00");
const SAT = "2026-12-19";
const SUN = "2026-12-20";
const agenda = parseAgenda({ "6": { MORNING: 2 } });
const day = (list: ReturnType<typeof availability>, d: string) => list.find((x) => x.day === d)!;

describe("parseAgenda", () => {
  it("limpa valores, limita a 20 e descarta períodos desconhecidos", () => {
    expect(parseAgenda({ "1": { MORNING: 99, NIGHT: 3, AFTERNOON: -1 }, "9": { MORNING: 1 }, "2": "x" })).toEqual({ "1": { MORNING: 20 } });
  });
  it("lixo vira agenda vazia", () => {
    expect(parseAgenda(null)).toEqual({});
    expect(parseAgenda("x")).toEqual({});
    expect(parseAgenda([1, 2])).toEqual({});
  });
  it("hasAgenda só com alguma vaga", () => {
    expect(hasAgenda({})).toBe(false);
    expect(hasAgenda(parseAgenda({ "1": { MORNING: 0 } }))).toBe(false);
    expect(hasAgenda(agenda)).toBe(true);
  });
});

describe("availability", () => {
  it("14 dias, começando hoje", () => {
    const list = availability(agenda, {}, now);
    expect(list).toHaveLength(14);
    expect(list[0].day).toBe("2026-12-16");
  });
  it("período cheio, fechado e o dia inteiro", () => {
    const list = availability(agenda, { [`${SAT}|MORNING`]: 2 }, now);
    expect(day(list, SAT).periods).toEqual({ MORNING: "full", AFTERNOON: "closed", EVENING: "closed", ANY: "full" });
    expect(day(list, SUN).periods).toEqual({ MORNING: "closed", AFTERNOON: "closed", EVENING: "closed", ANY: "closed" });
  });
  it("'qualquer horário' conta no total do dia, não no período", () => {
    const list = availability(agenda, { [`${SAT}|ANY`]: 1 }, now);
    expect(day(list, SAT).periods.MORNING).toBe("free");
    expect(day(list, SAT).periods.ANY).toBe("free");
    const full = availability(agenda, { [`${SAT}|ANY`]: 1, [`${SAT}|MORNING`]: 1 }, now);
    expect(day(full, SAT).periods.ANY).toBe("full");
    // o dia inteiro encheu: a vaga que sobrava na manhã já é do pedido "qualquer horário"
    expect(day(full, SAT).periods.MORNING).toBe("full");
  });
  it("pedidos 'qualquer horário' ocupam as vagas dos períodos quando o dia enche", () => {
    // quarta (3): manhã 1 + tarde 1 = 2 atendimentos no dia
    const wed = parseAgenda({ "3": { MORNING: 1, AFTERNOON: 1 } });
    const WED = "2026-12-23";
    expect(slotRefusal(wed, { [`${WED}|ANY`]: 2 }, `${WED}|MORNING`, now)).toBe("Esse período acabou de lotar. Escolha outro dia ou horário.");
    expect(slotRefusal(wed, { [`${WED}|MORNING`]: 1, [`${WED}|ANY`]: 1 }, `${WED}|AFTERNOON`, now)).toBe(
      "Esse período acabou de lotar. Escolha outro dia ou horário.",
    );
    // ainda cabe: 1 "qualquer horário" e a tarde livre
    expect(slotRefusal(wed, { [`${WED}|ANY`]: 1 }, `${WED}|MORNING`, now)).toBeNull();
    expect(day(availability(wed, { [`${WED}|ANY`]: 2 }, now), WED).periods).toEqual({ MORNING: "full", AFTERNOON: "full", EVENING: "closed", ANY: "full" });
  });
  it("sem agenda: tudo livre", () => {
    expect(day(availability({}, {}, now), SUN).periods.EVENING).toBe("free");
  });
});

describe("slotRefusal", () => {
  it("lotado, fechado e livre", () => {
    expect(slotRefusal(agenda, { [`${SAT}|MORNING`]: 2 }, `${SAT}|MORNING`, now)).toBe("Esse período acabou de lotar. Escolha outro dia ou horário.");
    expect(slotRefusal(agenda, {}, `${SAT}|AFTERNOON`, now)).toBe("A loja não atende nesse período. Escolha outro.");
    expect(slotRefusal(agenda, {}, `${SAT}|MORNING`, now)).toBeNull();
  });
  it("sem agenda ou sem preferência: nada a recusar", () => {
    expect(slotRefusal({}, {}, `${SUN}|MORNING`, now)).toBeNull();
    expect(slotRefusal(agenda, {}, null, now)).toBeNull();
  });
});
