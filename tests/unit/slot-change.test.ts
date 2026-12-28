import { describe, expect, it } from "vitest";
import { parseBooking } from "@/lib/booking";
import { autoConfirms, changeOpen, dueSlotReminder, MAX_SLOT_MOVES, nextSlotReminder, slotChange } from "@/lib/slot-change";

const at = (d: string) => new Date(`${d}:00-03:00`);

describe("configuração da agenda", () => {
  it("sem as opções novas, fica como era", () => {
    expect(parseBooking({ mode: "TIME", step: 30, pros: [] })).toEqual({ mode: "TIME", step: 30, pros: [] });
  });
  it("lê confirmar sozinho e prazo, e recusa valor estranho", () => {
    expect(parseBooking({ mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 })).toEqual({ mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 });
    expect(parseBooking({ mode: "TIME", step: 30, pros: [], auto: "sim", changeHours: 5 })).toEqual({ mode: "TIME", step: 30, pros: [] });
  });
});

describe("confirmar sozinho", () => {
  const booking = parseBooking({ mode: "TIME", auto: true });
  const ok = { booking, timed: true, mode: "PICKUP", leadTimeDays: null, items: [{ priceType: "FIXED" as const }] };
  it("horário marcado no local com preço confirma", () => {
    expect(autoConfirms(ok)).toBe(true);
    expect(autoConfirms({ ...ok, items: [{ priceType: "FROM" as const }] })).toBe(true);
  });
  it("o resto espera a loja", () => {
    expect(autoConfirms({ ...ok, booking: parseBooking({ mode: "TIME" }) })).toBe(false);
    expect(autoConfirms({ ...ok, timed: false })).toBe(false);
    expect(autoConfirms({ ...ok, mode: "DELIVERY" })).toBe(false);
    expect(autoConfirms({ ...ok, mode: null })).toBe(false);
    expect(autoConfirms({ ...ok, leadTimeDays: 3 })).toBe(false);
    expect(autoConfirms({ ...ok, items: [{ priceType: "FIXED" as const }, { priceType: "QUOTE" as const }] })).toBe(false);
  });
});

describe("remarcar e cancelar até o prazo", () => {
  const booking = parseBooking({ mode: "TIME", changeHours: 12 });
  const order = { status: "ACCEPTED", preferredSlot: "2026-12-30|15:00", slotMinutes: 60, slotMoves: 0, pixClaimedAt: null, paidAt: null };
  it("vale até 12 horas antes", () => {
    const c = slotChange(order, booking)!;
    expect(c).toEqual({ until: at("2026-12-30T03:00").toISOString(), movesLeft: MAX_SLOT_MOVES, hours: 12 });
    expect(changeOpen(c, at("2026-12-30T03:00"))).toBe(true);
    expect(changeOpen(c, at("2026-12-30T03:01"))).toBe(false);
  });
  it("usa o relógio da cidade da loja", () => {
    expect(slotChange({ ...order, tz: "America/Campo_Grande" }, booking)!.until).toBe(at("2026-12-30T04:00").toISOString());
  });
  it("não vale sem a opção, sem hora marcada, com o Pix avisado ou depois de atender", () => {
    expect(slotChange(order, parseBooking({ mode: "TIME" }))).toBeNull();
    expect(slotChange({ ...order, slotMinutes: null }, booking)).toBeNull();
    expect(slotChange({ ...order, preferredSlot: "2026-12-30|MORNING" }, booking)).toBeNull();
    expect(slotChange({ ...order, pixClaimedAt: new Date() }, booking)).toBeNull();
    expect(slotChange({ ...order, paidAt: new Date() }, booking)).toBeNull();
    for (const status of ["READY", "COMPLETED", "CANCELLED"]) expect(slotChange({ ...order, status }, booking)).toBeNull();
    expect(changeOpen(null)).toBe(false);
  });
  it("depois de 3 trocas só sobra cancelar", () => {
    expect(slotChange({ ...order, slotMoves: 3 }, booking)!.movesLeft).toBe(0);
  });
});

describe("lembretes do cliente", () => {
  const o = { status: "ACCEPTED", preferredSlot: "2026-12-30|15:00", slotMinutes: 60, acceptedAt: at("2026-12-26T10:00"), slotDayRemindedAt: null, slotHourRemindedAt: null };
  it("véspera e duas horas antes", () => {
    expect(nextSlotReminder(o, at("2026-12-28T10:00"))).toEqual(at("2026-12-29T15:00"));
    expect(dueSlotReminder(o, at("2026-12-29T14:59"))).toBeNull();
    expect(dueSlotReminder(o, at("2026-12-29T15:00"))).toBe("day");
    expect(nextSlotReminder({ ...o, slotDayRemindedAt: new Date() }, at("2026-12-29T15:01"))).toEqual(at("2026-12-30T13:00"));
    expect(dueSlotReminder(o, at("2026-12-30T13:00"))).toBe("hour");
  });
  it("um só de cada, e nada depois da hora", () => {
    expect(dueSlotReminder({ ...o, slotDayRemindedAt: new Date() }, at("2026-12-29T16:00"))).toBeNull();
    expect(dueSlotReminder({ ...o, slotHourRemindedAt: new Date() }, at("2026-12-30T14:00"))).toBeNull();
    expect(dueSlotReminder(o, at("2026-12-30T15:00"))).toBeNull();
    expect(nextSlotReminder(o, at("2026-12-30T14:00"))).toBeNull();
  });
  it("marcado em cima da hora não recebe lembrete do que acabou de fazer", () => {
    const today = { ...o, acceptedAt: at("2026-12-30T08:00") };
    expect(dueSlotReminder(today, at("2026-12-30T08:01"))).toBeNull();
    expect(nextSlotReminder(today, at("2026-12-30T08:01"))).toEqual(at("2026-12-30T13:00"));
    expect(dueSlotReminder({ ...o, acceptedAt: at("2026-12-30T12:30") }, at("2026-12-30T13:10"))).toBeNull();
  });
  it("só de horário confirmado", () => {
    expect(dueSlotReminder({ ...o, status: "NEW", acceptedAt: null }, at("2026-12-29T15:00"))).toBeNull();
    expect(nextSlotReminder({ ...o, slotMinutes: null }, at("2026-12-28T10:00"))).toBeNull();
  });
});
