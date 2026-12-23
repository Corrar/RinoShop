import { afterEach, describe, expect, it, vi } from "vitest";
import { freeTimes } from "@/lib/booking";
import { buildCalendar, googleCalendarLink, slotTimes } from "@/lib/calendar-feed";
import { buildOrderMessage, computeTotals } from "@/lib/cart";
import { storeStatus } from "@/lib/cart-reminder-rules";
import { googleEvent } from "@/lib/google-calendar";
import { openState, zonedClock } from "@/lib/hours";
import { etaText } from "@/lib/made-to-order";
import { storeClosedMessage } from "@/lib/orders";
import { resumeText } from "@/lib/order-pause";
import { cleanSlot, minutesNow, orderSlotText, periodOver, slotDay, slotDays, slotText } from "@/lib/preferred-slot";
import { onSaleAt } from "@/lib/sale-hours";
import { isScheduleTime, scheduleDays, scheduleDue, slotInstant } from "@/lib/scheduled-order";
import { SERVED_CITIES } from "@/lib/served-cities";
import { availability, parseAgenda } from "@/lib/service-agenda";
import { storeZone } from "@/lib/store-zone";

const MS = storeZone("MS");
const SP = storeZone("SP");
/** hora de Brasília; em Três Lagoas é uma hora a menos */
const br = (iso: string) => new Date(`${iso}-03:00`);
// 14/12/2026 é segunda-feira
const every = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]])));

afterEach(() => vi.useRealTimers());

describe("fuso da loja", () => {
  it("vem da UF: MS uma hora atrás, o resto em Brasília", () => {
    expect([MS, SP, storeZone(" ms "), storeZone(""), storeZone(null)]).toEqual([
      "America/Campo_Grande", "America/Sao_Paulo", "America/Campo_Grande", "America/Sao_Paulo", "America/Sao_Paulo",
    ]);
    expect(zonedClock(br("2026-12-14T19:28"), MS)).toEqual({ day: 1, minutes: 18 * 60 + 28 });
    // sem horário de verão: vale também no meio do ano
    expect(zonedClock(br("2026-07-14T19:28"), MS).minutes).toBe(18 * 60 + 28);
  });
  it("toda cidade atendida fica num estado cujo fuso é conhecido", () => {
    // UF nova: confira o fuso em store-zone.ts antes de acrescentar aqui
    expect(SERVED_CITIES.every((c) => ["SP", "MS"].includes(c.uf))).toBe(true);
  });

  it("aberta e fechada no relógio da cidade", () => {
    expect(openState(every, br("2026-12-14T08:30"), SP).open).toBe(true);
    expect(openState(every, br("2026-12-14T08:30"), MS)).toEqual({ open: false, label: "Abre hoje às 08:00" });
    expect(openState(every, br("2026-12-14T18:30"), SP).open).toBe(false);
    expect(openState(every, br("2026-12-14T18:30"), MS).open).toBe(true);
    expect(storeClosedMessage(every, br("2026-12-14T18:30"), MS)).toBeNull();
    expect(storeStatus({ openingHours: every, acceptingOrders: true, tz: MS }, br("2026-12-14T18:30"))).toEqual(
      storeStatus({ openingHours: every, acceptingOrders: true, tz: SP }, br("2026-12-14T17:30")),
    );
  });

  it("entre meia-noite de Brasília e a de MS ainda é o dia anterior lá", () => {
    const now = br("2026-12-15T00:30");
    expect(slotDay(now, 0, MS)).toBe("2026-12-14");
    expect(slotDay(now, 0, SP)).toBe("2026-12-15");
    expect(slotDays(now, MS)[0].day).toBe("2026-12-14");
    expect(minutesNow(now, MS)).toBe(23 * 60 + 30);
    expect(slotText("2026-12-15|18:30", now, { tz: MS })).toContain("amanhã");
    expect(orderSlotText({ preferredSlot: "2026-12-15|18:30", tz: MS }, now)).toContain("amanhã");
    expect(cleanSlot("2026-12-14|23:45", now, MS)).toBe("2026-12-14|23:45");
    expect(cleanSlot("2026-12-14|23:45", now, SP)).toBeNull();
    expect(availability(parseAgenda(null), {}, now, MS)[0].day).toBe("2026-12-14");
  });

  it("período do dia acaba uma hora depois da de Brasília", () => {
    const over = (hhmm: string, tz: typeof MS) => periodOver("2026-12-14", "MORNING", br(`2026-12-14T${hhmm}`), tz);
    expect(over("12:30", SP)).toBe(true);
    expect(over("12:30", MS)).toBe(false);
    expect(over("13:30", MS)).toBe(true);
  });

  it("pedido agendado: o instante é o do relógio da loja", () => {
    expect(slotInstant("2026-12-14|18:30", MS)!.toISOString()).toBe("2026-12-14T22:30:00.000Z");
    expect(slotInstant("2026-12-14|18:30")!.toISOString()).toBe("2026-12-14T21:30:00.000Z");
    const o = { preferredSlot: "2026-12-14|18:30", tz: MS };
    expect(scheduleDue(o, br("2026-12-14T18:40"))).toBe(false);
    expect(scheduleDue(o, br("2026-12-14T18:45"))).toBe(true);
    // 08:10 em MS: o primeiro horário é 09:00 (30 min depois de agora, de meia em meia hora)
    expect(scheduleDays(every, br("2026-12-14T09:10"), undefined, MS)[0].times[0]).toBe("09:00");
    expect(isScheduleTime(every, "2026-12-14|17:30", br("2026-12-14T18:00"), undefined, MS)).toBe(true);
    expect(isScheduleTime(every, "2026-12-14|17:30", br("2026-12-14T18:00"), undefined, SP)).toBe(false);
  });

  it("horário de venda do produto e horário marcado", () => {
    const lunch = [{ days: [0, 1, 2, 3, 4, 5, 6], from: "11:00", to: "14:00" }];
    expect(onSaleAt(lunch, br("2026-12-14T14:30"), MS)).toBe(true);
    expect(onSaleAt(lunch, br("2026-12-14T14:30"), SP)).toBe(false);
    const times = (tz: typeof MS) =>
      freeTimes({ day: "2026-12-14", openingHours: every, step: 60, minutes: 60, busy: [], pros: [], pro: null, now: br("2026-12-14T15:10"), tz });
    expect(times(MS)[0]).toBe("15:00");
    expect(times(SP)[0]).toBe("16:00");
  });

  it("pausa e previsão de encomenda mostram a hora da cidade", () => {
    expect(resumeText({ acceptingOrders: false, pausedUntil: br("2026-12-14T15:40") }, br("2026-12-14T15:00"), MS)).toContain("14:40");
    // aceito 00:30 de Brasília (23:30 do dia 14 em MS), prazo de 1 dia
    expect(etaText(br("2026-12-15T00:30"), 1440, MS)).toBe("até 15/12");
    expect(etaText(br("2026-12-15T00:30"), 1440, SP)).toBe("até 16/12");
  });

  it("agenda: evento e arquivo no fuso da loja", () => {
    const o = { id: "abc", number: 1, preferredSlot: "2026-12-14|09:00", slotMinutes: 60, customerName: "Ana", customerPhone: "", address: "", mode: "PICKUP", items: [], updatedAt: br("2026-12-14T08:00"), tz: MS };
    expect(slotTimes(o.preferredSlot, 60, MS)).toEqual({ allDay: false, start: "20261214T130000Z", end: "20261214T140000Z" });
    expect(googleEvent(o as never, "https://x")!.start).toMatchObject({ timeZone: "America/Campo_Grande" });
    expect(googleCalendarLink(o as never, "https://x")).toContain("ctz=America%2FCampo_Grande");
    const ics = buildCalendar("Loja", [o as never], "https://x", br("2026-12-14T08:00"), MS);
    expect(ics).toContain("X-WR-TIMEZONE:America/Campo_Grande");
    expect(ics).toContain("DTSTART:20261214T130000Z");
  });

  it("mensagem do WhatsApp usa o dia da cidade", () => {
    vi.useFakeTimers({ now: br("2026-12-15T00:10"), toFake: ["Date"] });
    const totals = computeTotals({ lines: [], mode: "PICKUP", deliveryFee: null, coupon: null });
    const text = buildOrderMessage({ storeName: "Loja", lines: [], totals, mode: "PICKUP", customer: { name: "Ana", address: "" }, payment: "PIX", preferredSlot: "2026-12-14|23:30", tz: MS });
    expect(text.toLowerCase()).toContain("hoje");
  });
});
