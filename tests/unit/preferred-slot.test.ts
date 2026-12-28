import { describe, expect, it } from "vitest";
import { BOOKING_DAYS_AHEAD, cleanSlot, parseSlot, periodOver, slotDay, slotDays, slotPassed, slotText, SLOT_DAYS_AHEAD } from "@/lib/preferred-slot";

// quarta, 16/12/2026, 10h em São Paulo
const NOW = new Date("2026-12-16T13:00:00Z");

describe("dia e horário preferido", () => {
  it("usa o dia de São Paulo, não o UTC", () => {
    // 01h UTC de 17/12 ainda é 16/12 às 22h em São Paulo
    expect(slotDay(new Date("2026-12-17T01:00:00Z"))).toBe("2026-12-16");
    expect(slotDay(NOW, 1)).toBe("2026-12-17");
  });

  it("lista os dias com Hoje e Amanhã na frente", () => {
    const days = slotDays(NOW);
    expect(days).toHaveLength(SLOT_DAYS_AHEAD);
    expect(days[0]).toEqual({ day: "2026-12-16", label: "Hoje" });
    expect(days[1]).toEqual({ day: "2026-12-17", label: "Amanhã" });
    expect(days[2]).toEqual({ day: "2026-12-18", label: "Sex 18/12" });
  });

  it("vira o ano sem errar o dia", () => {
    expect(slotDay(new Date("2026-12-31T15:00:00Z"), 1)).toBe("2027-01-01");
  });

  it("aceita só dia dentro do prazo e período conhecido", () => {
    expect(cleanSlot("2026-12-18|AFTERNOON", NOW)).toBe("2026-12-18|AFTERNOON");
    expect(cleanSlot("2026-12-16|ANY", NOW)).toBe("2026-12-16|ANY");
    expect(cleanSlot("2026-12-15|MORNING", NOW)).toBeNull(); // ontem
    expect(cleanSlot("2027-03-01|MORNING", NOW)).toBeNull(); // longe demais
    expect(cleanSlot("2026-12-18|MIDNIGHT", NOW)).toBeNull();
    expect(cleanSlot("amanhã cedo", NOW)).toBeNull();
    expect(cleanSlot("2026-13-45|MORNING", NOW)).toBeNull();
    expect(cleanSlot(null, NOW)).toBeNull();
    expect(cleanSlot(42, NOW)).toBeNull();
  });

  it("horário marcado: 60 dias, virando o mês e o ano; sem dizer nada, continuam os 14", () => {
    const days = slotDays(NOW, undefined, BOOKING_DAYS_AHEAD);
    expect(days).toHaveLength(60);
    expect(new Set(days.map((d) => d.day)).size).toBe(60);
    expect(days.slice(0, SLOT_DAYS_AHEAD)).toEqual(slotDays(NOW));
    expect(days[16]).toEqual({ day: "2027-01-01", label: "Sex 01/01" });
    expect(days[59]).toEqual({ day: "2027-02-13", label: "Sáb 13/02" });
    expect(cleanSlot("2027-02-13|09:00", NOW, undefined, BOOKING_DAYS_AHEAD)).toBe("2027-02-13|09:00");
    expect(cleanSlot("2027-02-14|09:00", NOW, undefined, BOOKING_DAYS_AHEAD)).toBeNull();
    expect(cleanSlot("2026-12-29|09:00", NOW)).toBe("2026-12-29|09:00");
    expect(cleanSlot("2026-12-30|09:00", NOW)).toBeNull();
  });
  it("o último dia é contado no relógio da loja: em MS o ano ainda não virou", () => {
    // 00h30 de 01/01 em Brasília, 23h30 de 31/12 em MS
    const newYear = new Date("2027-01-01T03:30:00Z");
    const last = (tz?: "America/Campo_Grande") => slotDays(newYear, tz, BOOKING_DAYS_AHEAD).at(-1)!.day;
    expect([last(), last("America/Campo_Grande")]).toEqual(["2027-03-01", "2027-02-28"]);
    expect(cleanSlot("2027-03-01|09:00", newYear, undefined, BOOKING_DAYS_AHEAD)).toBe("2027-03-01|09:00");
    expect(cleanSlot("2027-03-01|09:00", newYear, "America/Campo_Grande", BOOKING_DAYS_AHEAD)).toBeNull();
  });

  it("período de hoje que já acabou não vale ('Hoje, Manhã' às 21h)", () => {
    const night = new Date("2026-12-17T00:00:00Z"); // 21h de 16/12 em São Paulo
    expect(cleanSlot("2026-12-16|MORNING", night)).toBeNull();
    expect(cleanSlot("2026-12-16|AFTERNOON", night)).toBeNull();
    expect(cleanSlot("2026-12-16|EVENING", night)).toBe("2026-12-16|EVENING");
    expect(cleanSlot("2026-12-16|ANY", night)).toBe("2026-12-16|ANY");
    expect(cleanSlot("2026-12-17|MORNING", night)).toBe("2026-12-17|MORNING");
    // meio-dia em ponto: a manhã acabou, a tarde vale
    const noon = new Date("2026-12-16T15:00:00Z");
    expect(periodOver("2026-12-16", "MORNING", noon)).toBe(true);
    expect(periodOver("2026-12-16", "AFTERNOON", noon)).toBe(false);
    expect(periodOver("2026-12-16", "MORNING", NOW)).toBe(false);
  });

  it("sacola que ficou aberta depois da meia-noite: o dia de ontem já passou, em qualquer período ou hora", () => {
    // 00h11 de 17/12 em São Paulo; o cliente tinha escolhido "Hoje, Noite" no dia 16
    const after = new Date("2026-12-17T03:11:00Z");
    for (const s of ["MORNING", "EVENING", "ANY", "19:00", "23:59"]) expect(slotPassed(parseSlot(`2026-12-16|${s}`)!, after), s).toBe(true);
    for (const s of ["MORNING", "ANY", "09:00"]) {
      expect(slotPassed(parseSlot(`2026-12-17|${s}`)!, after), s).toBe(false);
      expect(slotPassed(parseSlot(`2026-12-18|${s}`)!, after), s).toBe(false);
    }
    // vale o relógio da cidade da loja: em Mato Grosso do Sul ainda são 23h11 do dia 16
    expect(slotPassed(parseSlot("2026-12-16|EVENING")!, after, "America/Campo_Grande")).toBe(false);
    expect(slotPassed(parseSlot("2026-12-16|19:00")!, after, "America/Campo_Grande")).toBe(true);
  });

  it("escreve do jeito que se fala", () => {
    expect(slotText("2026-12-16|MORNING", NOW)).toBe("hoje, de manhã");
    expect(slotText("2026-12-17|EVENING", NOW)).toBe("amanhã, à noite");
    expect(slotText("2026-12-18|AFTERNOON", NOW)).toBe("sexta, 18/12, à tarde");
    expect(slotText("2026-12-19|ANY", NOW)).toBe("sábado, 19/12, em qualquer horário");
    expect(slotText("", NOW)).toBe("");
    expect(slotText("lixo", NOW)).toBe("");
  });

  it("lê o que foi gravado", () => {
    expect(parseSlot("2026-12-18|AFTERNOON")).toEqual({ day: "2026-12-18", period: "AFTERNOON" });
    expect(parseSlot(null)).toBeNull();
  });
});

describe("horário marcado no mesmo campo", () => {
  // sexta, 18/12/2026, 10h em São Paulo
  const FRI = new Date("2026-12-18T13:00:00Z");

  it("aceita hora exata dentro do prazo", () => {
    expect(cleanSlot("2026-12-19|09:30", FRI)).toBe("2026-12-19|09:30");
    expect(cleanSlot("2026-12-19|09:35", FRI)).toBe("2026-12-19|09:35");
    expect(cleanSlot("2026-12-19|9:30", FRI)).toBeNull();
    expect(cleanSlot("2026-12-19|24:00", FRI)).toBeNull();
    // loja que abre 08:07: os horários saem de 08:07, 08:37… e precisam valer
    expect(cleanSlot("2026-12-19|08:07", FRI)).toBe("2026-12-19|08:07");
    expect(cleanSlot("2026-12-19|09:60", FRI)).toBeNull();
    // hoje, hora que já passou
    expect(cleanSlot("2026-12-18|09:30", FRI)).toBeNull();
    expect(cleanSlot("2026-12-18|10:30", FRI)).toBe("2026-12-18|10:30");
  });

  it("lê a hora", () => {
    expect(parseSlot("2026-12-19|09:30")).toEqual({ day: "2026-12-19", time: "09:30" });
  });

  it("escreve hora, profissional e duração", () => {
    expect(slotText("2026-12-19|09:30", FRI, { minutes: 90, professional: "Ana" })).toBe("amanhã, às 09:30 · com Ana · 1h30");
    expect(slotText("2026-12-21|14:00", FRI, { minutes: 60 })).toBe("segunda, 21/12, às 14:00 · 1h");
    expect(slotText("2026-12-19|09:30", FRI, { minutes: 45 })).toBe("amanhã, às 09:30 · 45 min");
    expect(slotText("2026-12-19|09:30", FRI)).toBe("amanhã, às 09:30");
    expect(slotText("2026-12-19|MORNING", FRI, { minutes: 90, professional: "Ana" })).toBe("amanhã, de manhã");
  });
});

describe("texto do pedido gravado", () => {
  it("junta duração e profissional só na hora marcada", async () => {
    const { orderSlotDateText, orderSlotText, isTimedSlot } = await import("@/lib/preferred-slot");
    const FRI = new Date("2026-12-18T13:00:00Z");
    expect(orderSlotText({ preferredSlot: "2026-12-19|14:00", slotMinutes: 60, professionalName: "Bia" }, FRI)).toBe("amanhã, às 14:00 · com Bia · 1h");
    expect(orderSlotText({ preferredSlot: "2026-12-19|MORNING" }, FRI)).toBe("amanhã, de manhã");
    // no e-mail, a data mesmo quando é hoje ou amanhã
    const today = slotDay(new Date());
    expect(orderSlotDateText({ preferredSlot: `${today}|14:00` })).toContain(`, ${today.slice(8)}/${today.slice(5, 7)}, às 14:00`);
    expect(orderSlotDateText({ preferredSlot: null })).toBe("");
    expect(isTimedSlot("2026-12-19|14:00")).toBe(true);
    expect(isTimedSlot("2026-12-19|ANY")).toBe(false);
    expect(isTimedSlot(null)).toBe(false);
  });
});
