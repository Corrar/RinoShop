/** Horário marcado na sacola: quando confirma na hora, até quando muda e o que o aviso no celular promete. */
import { describe, expect, it } from "vitest";
import { bagConfirms, changeRuleText, placedBooking, reminderText } from "@/components/site/cart/booking-texts";

const tz = "America/Sao_Paulo" as const;
// segunda, 28/12, 10:00 na loja
const now = new Date("2026-12-28T13:00:00Z");

describe("confirma na hora?", () => {
  const bag = { auto: true, timed: true, mode: "PICKUP", leadDays: null, lines: [{ priceType: "FROM" as const }, {}] };
  it("só no local, com preço e com a opção ligada", () => {
    expect(bagConfirms(bag)).toBe(true);
    expect(bagConfirms({ ...bag, auto: undefined })).toBe(false);
    expect(bagConfirms({ ...bag, timed: false })).toBe(false);
    expect(bagConfirms({ ...bag, mode: "DELIVERY" })).toBe(false);
    expect(bagConfirms({ ...bag, mode: null })).toBe(false);
    expect(bagConfirms({ ...bag, leadDays: 2 })).toBe(false);
    expect(bagConfirms({ ...bag, lines: [{}, { priceType: "QUOTE" }] })).toBe(false);
  });
});

describe("antes de enviar", () => {
  it("diz o prazo da loja", () => {
    expect(changeRuleText({ hours: 12, slot: null, tz }, now)).toBe("Dá para remarcar ou cancelar pelo app até 12 horas antes.");
    expect(changeRuleText({ hours: 12, slot: "2026-12-30|15:00", tz }, now)).toBe("Dá para remarcar ou cancelar pelo app até 12 horas antes.");
  });
  it("horário perto demais: não promete o que já não dá", () => {
    expect(changeRuleText({ hours: 12, slot: "2026-12-28|15:00", tz }, now)).toBe("Falta menos de 12 horas: para remarcar ou cancelar, fale com a loja.");
  });
  it("loja que não deixa mudar pelo app", () => {
    expect(changeRuleText({ hours: undefined, slot: null, tz }, now)).toBe("Para remarcar ou cancelar, fale com a loja.");
  });
});

describe("depois de enviar", () => {
  it("o dia e a hora em que o prazo acaba", () => {
    expect(placedBooking({ slot: "2026-12-30|15:00", hours: 12, confirmed: true, tz }, now).note).toBe("Dá para remarcar ou cancelar pelo app até quarta, 30/12, às 03:00.");
  });
  it("sem prazo, ou prazo que já passou: fala com a loja", () => {
    for (const o of [{ slot: "2026-12-30|15:00", hours: undefined }, { slot: "2026-12-28|15:00", hours: 12 as const }])
      expect(placedBooking({ ...o, confirmed: true, tz }, now).note).toBe("Para remarcar ou cancelar, fale com a loja.");
  });
  it("esperando a loja: diz o horário pedido e não promete que está marcado", () => {
    const b = placedBooking({ slot: "2026-12-30|15:00", hours: 12, confirmed: false, tz }, now);
    expect(b.note).toBe("Você pediu quarta, 30/12, às 15:00. A loja confirma e você vê aqui.");
  });
});

describe("o que o aviso promete", () => {
  const text = (slot: string, confirmed = true) => reminderText({ slot, confirmed, tz }, now);
  it("véspera e 2 horas antes", () => {
    expect(text("2026-12-30|15:00")).toBe("Lembramos na véspera e 2 horas antes, e avisamos se algo mudar.");
  });
  it("marcado para amanhã cedo: só o de 2 horas; para daqui a pouco: nenhum", () => {
    expect(text("2026-12-29|09:00")).toBe("Lembramos 2 horas antes, e avisamos se algo mudar.");
    expect(text("2026-12-28|12:00")).toBe("Avisamos neste aparelho se algo mudar.");
  });
  it("esperando a loja: avisa a confirmação antes", () => {
    expect(text("2026-12-30|15:00", false)).toBe("Avisamos quando a loja confirmar e lembramos na véspera e 2 horas antes.");
    expect(text("2026-12-28|12:00", false)).toBe("Avisamos quando a loja confirmar.");
  });
});
