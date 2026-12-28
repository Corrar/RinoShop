import { describe, expect, it } from "vitest";
import { orderButtonLabel } from "@/lib/order-whatsapp";
import { orderNextLabel, orderStatusLabel } from "@/lib/constants";
import { liveOrders } from "@/lib/home-personal-rules";
import { orderStatusPush, waitingTitle } from "@/lib/push";
import { canSchedule, isScheduled, isScheduleTime, orderLate, reminderDelay, scheduleDays, scheduleDue, slotInstant, takesEta } from "@/lib/scheduled-order";

/** quarta-feira 23/12/2026 no horário de Brasília */
const at = (hhmm: string, day = "2026-12-23") => new Date(`${day}T${hhmm}:00-03:00`);
const night = JSON.stringify({ "3": [["18:00", "23:00"]], "4": [["18:00", "23:00"]], "6": [["11:00", "14:00"], ["18:00", "22:00"]] });

describe("dias e horários para agendar", () => {
  it("só horários em que a loja está aberta, a partir de 30 min depois de abrir", () => {
    const [today, tomorrow] = scheduleDays(night, at("10:00"));
    expect(today).toMatchObject({ day: "2026-12-23", label: "Hoje" });
    expect(today.times[0]).toBe("18:30");
    expect(today.times.at(-1)).toBe("22:30");
    expect(tomorrow.label).toBe("Amanhã");
  });
  it("depois de fechar, começa no próximo dia aberto e pula dia sem funcionamento", () => {
    expect(scheduleDays(night, at("23:30")).map((d) => d.day)).toEqual(["2026-12-24", "2026-12-26", "2026-12-30"]);
  });
  it("almoço: fechada entre dois turnos só oferece a parte que falta do dia", () => {
    const sat = scheduleDays(night, at("15:00", "2026-12-26"))[0];
    expect(sat.day).toBe("2026-12-26");
    expect(sat.times[0]).toBe("18:30");
  });
  it("nunca oferece horário que já passou nem com menos de 30 min", () => {
    expect(scheduleDays(night, at("19:10"))[0].times[0]).toBe("20:00");
  });
  it("abre em hora quebrada: arredonda para a meia hora seguinte", () => {
    expect(scheduleDays(JSON.stringify({ "3": [["18:15", "21:00"]] }), at("10:00"))[0].times[0]).toBe("19:00");
  });
  it("turno que vira a madrugada oferece até 23:30; 24 horas também", () => {
    expect(scheduleDays(JSON.stringify({ "3": [["20:00", "02:00"]] }), at("10:00"))[0].times.at(-1)).toBe("23:30");
    expect(scheduleDays(JSON.stringify({ "3": [["00:00", "00:00"]] }), at("10:00"))[0].times.at(-1)).toBe("23:30");
  });
  it("sem horário cadastrado não há o que oferecer", () => {
    expect(scheduleDays("{}", at("10:00"))).toEqual([]);
    expect(scheduleDays(null, at("10:00"))).toEqual([]);
  });
});

describe("conferência no servidor", () => {
  it("aceita só o que a sacola ofereceria", () => {
    expect(isScheduleTime(night, "2026-12-23|18:30", at("10:00"))).toBe(true);
    for (const bad of ["2026-12-23|17:30", "2026-12-23|18:40", "2026-12-25|18:30", "2027-01-30|18:30", "2026-12-23|EVENING", "x", null])
      expect(isScheduleTime(night, bad, at("10:00"))).toBe(false);
  });
  it("o cliente demorou uns minutos para enviar: o horário escolhido ainda vale até a hora dele", () => {
    expect(isScheduleTime(night, "2026-12-23|18:30", at("18:10"))).toBe(true);
    expect(isScheduleTime(night, "2026-12-23|18:30", at("18:31"))).toBe(false);
  });
  it("perto de fechar, todo horário que a sacola mostra passa na conferência", () => {
    for (const now of [at("22:10"), at("15:00", "2026-12-26"), at("10:00")])
      for (const d of scheduleDays(night, now)) for (const t of d.times) expect(isScheduleTime(night, `${d.day}|${t}`, now)).toBe(true);
  });
  it("só loja que não é de serviço, com a chave ligada, e sacola sem encomenda", () => {
    const ok = { kind: "food" as const, acceptsScheduled: true, hasMadeToOrder: false };
    expect(canSchedule(ok)).toBe(true);
    expect(canSchedule({ ...ok, kind: "service" })).toBe(false);
    expect(canSchedule({ ...ok, acceptsScheduled: false })).toBe(false);
    expect(canSchedule({ ...ok, hasMadeToOrder: true })).toBe(false);
  });
});

describe("pedido agendado gravado", () => {
  it("hora sem duração é agendado; com duração é atendimento marcado", () => {
    expect(isScheduled({ preferredSlot: "2026-12-24|18:30", slotMinutes: null })).toBe(true);
    expect(isScheduled({ preferredSlot: "2026-12-24|18:30", slotMinutes: 60 })).toBe(false);
    expect(isScheduled({ preferredSlot: "2026-12-24|EVENING", slotMinutes: null })).toBe(false);
    expect(isScheduled({ preferredSlot: null, slotMinutes: null })).toBe(false);
  });
  it("hora de preparar: a partir de 45 min antes", () => {
    const o = { preferredSlot: "2026-12-24|18:30", slotMinutes: null };
    expect(slotInstant(o.preferredSlot)?.toISOString()).toBe("2026-12-24T21:30:00.000Z");
    expect(scheduleDue(o, at("17:44", "2026-12-24"))).toBe(false);
    expect(scheduleDue(o, at("17:45", "2026-12-24"))).toBe(true);
    expect(scheduleDue({ preferredSlot: null, slotMinutes: null }, at("17:45"))).toBe(false);
  });
});

describe("previsão em minutos ao aceitar", () => {
  const now = at("10:00", "2026-12-26"); // sábado
  const o = (preferredSlot: string | null, slotMinutes: number | null = null, extra = {}) => ({ preferredSlot, slotMinutes, ...extra });
  it("só para o que é para agora ou para hoje sem hora certa", () => {
    expect(takesEta(o(null), now)).toBe(true);
    expect(takesEta(o("2026-12-26|AFTERNOON"), now)).toBe(true);
    // hora marcada ou outro dia: quem manda é o combinado
    expect(takesEta(o("2026-12-28|09:00", 60), now)).toBe(false);
    expect(takesEta(o("2026-12-26|15:00", 60), now)).toBe(false);
    expect(takesEta(o("2026-12-26|19:00"), now)).toBe(false);
    expect(takesEta(o("2026-12-28|MORNING"), now)).toBe(false);
    // encomenda: a previsão é em dias
    expect(takesEta(o("2026-12-28|MORNING", null, { leadTimeDays: 5 }), now)).toBe(true);
  });
  it("o dia é o do relógio da loja: 0h30 de domingo em Brasília ainda é sábado em Três Lagoas", () => {
    const late = at("00:30", "2026-12-27");
    expect(takesEta(o("2026-12-27|ANY"), late)).toBe(true);
    expect(takesEta(o("2026-12-27|ANY", null, { tz: "America/Campo_Grande" }), late)).toBe(false);
  });
  it("atendimento marcado atrasa pela hora dele, não pela previsão nem pela hora do aceite", () => {
    const b = { status: "ACCEPTED", createdAt: at("09:00", "2026-12-26").toISOString(), acceptedAt: at("09:05", "2026-12-26").toISOString(), etaMinutes: 30, preferredSlot: "2026-12-28|09:00", slotMinutes: 60 };
    expect(orderLate(b, now)).toBe(false);
    // durante o atendimento a pessoa está na cadeira: só atrasa depois que ele acaba
    expect(orderLate(b, at("09:01", "2026-12-28"))).toBe(false);
    expect(orderLate(b, at("10:01", "2026-12-28"))).toBe(true);
    expect(orderLate({ ...b, slotMinutes: null }, at("09:01", "2026-12-28"))).toBe(true);
    expect(orderLate({ ...b, preferredSlot: null, slotMinutes: null }, now)).toBe(true);
    // esperando a loja aceitar: 5 minutos, menos no agendado que ainda está longe
    expect(orderLate({ ...b, status: "NEW", acceptedAt: null }, now)).toBe(true);
    expect(orderLate({ ...b, status: "NEW", acceptedAt: null, slotMinutes: null }, now)).toBe(false);
    // remarcado: a espera conta da troca, não de quando o pedido nasceu
    expect(orderLate({ ...b, status: "NEW", acceptedAt: null, movedAt: new Date(now.getTime() - 60_000).toISOString() }, now)).toBe(false);
  });
});

describe("no topo do início", () => {
  const now = at("17:00", "2026-12-26");
  const o = { channel: "APP", status: "ACCEPTED", createdAt: at("23:30") };
  it("pedido agendado há dias continua aparecendo até a hora dele", () => {
    expect(liveOrders([{ ...o, preferredSlot: "2026-12-26|18:30", slotMinutes: null }], now)).toHaveLength(1);
    expect(liveOrders([{ ...o, preferredSlot: null, slotMinutes: null }], now)).toHaveLength(0);
    expect(liveOrders([{ ...o, preferredSlot: "2026-12-24|18:30", slotMinutes: null }], now)).toHaveLength(0);
  });
});

describe("textos", () => {
  it("aceito mas para depois não diz 'Em preparo'", () => {
    expect(orderStatusLabel("ACCEPTED", "PICKUP", false, false, true)).toBe("Agendado");
    expect(orderStatusLabel("ACCEPTED", "PICKUP")).toBe("Em preparo");
    expect(orderStatusLabel("READY", "PICKUP", false, false, true)).toBe("Pronto para retirar");
  });
  it("botão da loja: em serviço usa as mesmas palavras que o cliente vê no pedido", () => {
    expect(orderNextLabel("ACCEPTED", "DELIVERY")).toBe("Saiu para entrega");
    expect(orderNextLabel("READY", "PICKUP")).toBe("Marcar como retirado");
    for (const mode of ["DELIVERY", "PICKUP", null]) {
      expect(orderNextLabel("NEW", mode, true)).toBe("Aceitar pedido");
      expect(orderNextLabel("ACCEPTED", mode, true)).toBe(orderStatusLabel("READY", mode, true));
      expect(orderNextLabel("READY", mode, true)).toBe("Marcar como concluído");
    }
    expect(orderNextLabel("COMPLETED", "DELIVERY", true)).toBeNull();
    // com dia ou hora marcada, a loja aceita o horário
    expect(orderNextLabel("NEW", "PICKUP", true, true)).toBe("Aceitar horário");
    expect(orderNextLabel("ACCEPTED", "PICKUP", true, true)).toBe(orderStatusLabel("READY", "PICKUP", true));
  });
  it("aviso ao cliente fala do dia e da hora", () => {
    const p = orderStatusPush({ status: "ACCEPTED", mode: "PICKUP", storeName: "Pastelaria", etaMinutes: null, cancelledBy: null, cancelReason: null, scheduledWhen: "amanhã, às 18:30" });
    expect(p).toEqual({ title: "Pastelaria confirmou seu pedido agendado", body: "Combinado para amanhã, às 18:30. Avisamos quando ficar pronto." });
  });
  it("aviso de serviço usa as palavras do pedido, sem entrega nem retirada", () => {
    const base = { storeName: "Zé Eletricista", kind: "service" as const, etaMinutes: null, cancelledBy: null, cancelReason: null };
    expect(orderStatusPush({ ...base, status: "READY", mode: "DELIVERY" })).toEqual({ title: "Profissional a caminho", body: "Zé Eletricista está indo até você." });
    expect(orderStatusPush({ ...base, status: "READY", mode: "PICKUP" })).toEqual({ title: "Pronto para atender você", body: "Zé Eletricista está à sua espera." });
    for (const mode of ["DELIVERY", "PICKUP"])
      for (const scheduledWhen of [null, "amanhã, às 18:30"]) {
        const p = orderStatusPush({ ...base, status: "ACCEPTED", mode, scheduledWhen });
        expect(p?.title).toMatch(/confirmou seu pedido/);
        expect(p?.body).not.toMatch(/preparad|entrega|ficar pronto/);
      }
  });
  it("lembrete de pedido parado conta como as outras telas", () => {
    expect(waitingTitle(7, 12)).toBe("Pedido #0007 esperando há 12 min");
    expect(waitingTitle(7, 605)).toBe("Pedido #0007 esperando há 10 h 5 min");
  });
  it("botão da sacola", () => {
    const b = { sending: false, paused: false, closed: false, onlyQuote: false, viaWhatsApp: true, openLabel: "Abre às 18:00" };
    expect(orderButtonLabel({ ...b, scheduled: true })).toBe("Agendar pelo WhatsApp");
    expect(orderButtonLabel({ ...b, viaWhatsApp: false, scheduled: true })).toBe("Agendar pedido");
    expect(orderButtonLabel({ ...b, paused: true, scheduled: true })).toBe("Pedidos pausados");
  });
});

describe("espera até o lembrete", () => {
  const slot = "2026-12-23|19:00";
  it("vai até 45 min antes, no relógio da cidade", () => {
    expect(reminderDelay({ preferredSlot: slot }, at("12:15"))).toBe(6 * 3600);
    // Três Lagoas está uma hora atrás de Brasília
    expect(reminderDelay({ preferredSlot: slot, tz: "America/Campo_Grande" }, at("12:15"))).toBe(7 * 3600);
  });
  it("arredonda para cima: nunca chega antes da hora", () => {
    const now = new Date(at("18:14").getTime() + 100);
    const wait = reminderDelay({ preferredSlot: slot }, now)!;
    expect(wait).toBe(60);
    expect(scheduleDue({ preferredSlot: slot }, new Date(now.getTime() + wait * 1000))).toBe(true);
  });
  it("sem espera quando já está na hora, não é agendado ou é atendimento marcado", () => {
    expect(reminderDelay({ preferredSlot: slot }, at("18:15"))).toBeNull();
    expect(reminderDelay({ preferredSlot: slot }, at("20:00"))).toBeNull();
    expect(reminderDelay({ preferredSlot: null }, at("12:00"))).toBeNull();
    expect(reminderDelay({ preferredSlot: "2026-12-23|NIGHT" }, at("12:00"))).toBeNull();
    expect(reminderDelay({ preferredSlot: slot, slotMinutes: 60 }, at("12:00"))).toBeNull();
  });
});
