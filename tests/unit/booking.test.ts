import { describe, expect, it } from "vitest";
import { bookableWhenClosed, bookingMinutes, lineMinutes, serviceMinutes, bookingSaveError, busyPros, freeTimes, parseBooking, periodOfTime, pickProfessional, timeBookingOn, toMinutes, type Busy, bookingTooLong, MAX_BOOKING_MINUTES } from "@/lib/booking";

// sexta, 18/12/2026, 10h em São Paulo; o sábado é 19/12
const NOW = new Date("2026-12-18T13:00:00Z");
const SAT = "2026-12-19";
const HOURS = JSON.stringify({ "6": [["08:00", "12:00"], ["14:00", "18:00"]] });
const ANA = { id: "a", name: "Ana", days: [6] };
const BIA = { id: "b", name: "Bia", days: [6] };
const base = { day: SAT, openingHours: HOURS, step: 30, minutes: 60, busy: [] as Busy[], pros: [], pro: null, now: NOW };

describe("horário marcado: configuração", () => {
  it("limpa o que vier do painel", () => {
    expect(
      parseBooking({ mode: "TIME", step: 45, pros: [{ id: "a", name: " Ana ", days: [6, 9] }, { id: "b", name: "", days: [1] }] }),
    ).toEqual({ mode: "TIME", step: 30, pros: [{ id: "a", name: "Ana", days: [6] }] });
    expect(parseBooking(null)).toEqual({ mode: "PERIOD", step: 30, pros: [] });
    expect(parseBooking("lixo")).toEqual({ mode: "PERIOD", step: 30, pros: [] });
    expect(parseBooking('{"mode":"TIME","step":15}')).toEqual({ mode: "TIME", step: 15, pros: [] });
  });

  it("corta em 10 profissionais e tira ids repetidos e quem não atende dia nenhum", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, days: [1] }));
    expect(parseBooking({ mode: "TIME", step: 30, pros: many }).pros).toHaveLength(10);
    const dup = parseBooking({ mode: "TIME", pros: [ANA, { ...ANA, name: "Outra" }, { id: "c", name: "Cris", days: [] }] });
    expect(dup.pros).toEqual([ANA]);
  });

  it("só liga com horário de funcionamento cadastrado", () => {
    expect(timeBookingOn(parseBooking({ mode: "TIME" }), HOURS)).toBe(true);
    expect(timeBookingOn(parseBooking({ mode: "TIME" }), "{}")).toBe(false);
    expect(timeBookingOn(parseBooking({ mode: "PERIOD" }), HOURS)).toBe(false);
  });

  it("não salva horário marcado sem horário de funcionamento", () => {
    expect(bookingSaveError(parseBooking({ mode: "TIME" }), "{}")).toBe("Cadastre o horário de funcionamento antes de usar horário marcado.");
    expect(bookingSaveError(parseBooking({ mode: "TIME" }), HOURS)).toBeNull();
    expect(bookingSaveError(parseBooking({ mode: "PERIOD" }), "{}")).toBeNull();
  });

  it("loja fechada: só a sacola com serviço de duração, na loja com horário marcado, pode ir agora", () => {
    expect(bookableWhenClosed(true, [{ durationMin: 60, qty: 1 }, { qty: 1 }])).toBe(true);
    expect(bookableWhenClosed(true, [{ qty: 1 }])).toBe(false);
    expect(bookableWhenClosed(false, [{ durationMin: 60, qty: 1 }])).toBe(false);
    expect(bookableWhenClosed(undefined, [{ durationMin: 60, qty: 1 }])).toBe(false);
  });

  it("soma só os itens com duração", () => {
    expect(bookingMinutes([{ durationMin: 60, qty: 1 }, { durationMin: null, qty: 3 }, { durationMin: 30, qty: 2 }])).toBe(120);
    expect(bookingMinutes([{ qty: 2 }])).toBe(0);
  });

  it("serviço por hora ocupa as horas pedidas, mesmo sem tempo cadastrado", () => {
    const hour = { unit: "hora", min: 1000, step: 500, weigh: false } as const;
    // o tempo de antes (15 min) não vale para quem passou a vender por hora
    for (const durationMin of [null, 15]) expect(serviceMinutes({ durationMin, measure: hour })).toBe(60);
    expect(serviceMinutes({ durationMin: 90, measure: { ...hour, unit: "m2" } })).toBe(90);
    expect(serviceMinutes({ durationMin: null, measure: null })).toBeNull();
    const item = { durationMin: 60, measure: { unit: "hora" as const, asked: 3000 }, qty: 1 };
    expect(bookingMinutes([item, { durationMin: 30, qty: 1 }])).toBe(210);
    expect(lineMinutes({ ...item, measure: { unit: "hora", asked: 1500 }, options: [{ minutes: 30 }] })).toBe(120);
    // m² não diz quanto tempo leva: vale o tempo do cadastro
    expect(lineMinutes({ durationMin: 90, measure: { unit: "m2", asked: 40_000 } })).toBe(90);
  });

  it("converte hora e período", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(periodOfTime("09:30")).toBe("MORNING");
    expect(periodOfTime("12:00")).toBe("AFTERNOON");
    expect(periodOfTime("18:00")).toBe("EVENING");
  });
});

describe("horário marcado: horários livres", () => {
  it("segue o funcionamento e o passo, sem atravessar o almoço", () => {
    const t = freeTimes(base);
    expect(t.slice(0, 8)).toEqual(["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "14:00"]);
    expect(t.at(-1)).toBe("17:00");
    expect(t).not.toContain("11:30");
  });

  it("não sobrepõe outro atendimento", () => {
    const t = freeTimes({ ...base, busy: [{ day: SAT, start: 570, end: 630, pro: null }] });
    expect(t).not.toContain("09:00");
    expect(t).not.toContain("09:30");
    expect(t).not.toContain("10:00");
    expect(t).toContain("08:30");
    expect(t).toContain("10:30");
    // ocupado em outro dia não atrapalha
    expect(freeTimes({ ...base, busy: [{ day: "2026-12-26", start: 570, end: 630, pro: null }] })).toContain("09:30");
  });

  it("com profissionais, basta uma livre", () => {
    const busy: Busy[] = [{ day: SAT, start: 540, end: 600, pro: "a" }];
    const opts = { ...base, busy, pros: [ANA, BIA] };
    expect(freeTimes(opts)).toContain("09:00");
    expect(freeTimes({ ...opts, pro: "a" })).not.toContain("09:00");
    expect(freeTimes({ ...opts, pro: "b" })).toContain("09:00");
    expect(pickProfessional({ ...opts, time: "09:00" })).toEqual(BIA);
    expect(pickProfessional({ ...opts, time: "08:00" })).toEqual(ANA);
    expect(pickProfessional({ ...opts, pro: "a", time: "09:00" })).toBeNull();
  });

  it("pedido sem profissional ocupa todas", () => {
    const opts = { ...base, busy: [{ day: SAT, start: 540, end: 600, pro: null }], pros: [ANA, BIA] };
    expect(freeTimes(opts)).not.toContain("09:00");
    expect(freeTimes({ ...opts, pro: "b" })).not.toContain("09:00");
    expect(pickProfessional({ ...opts, time: "09:00" })).toBeNull();
  });

  it("profissional tirada e cadastrada de novo continua com os horários que já tinha", () => {
    const again = { id: "novo", name: "Ana", days: [6] };
    // o pedido guardou o id antigo e o nome da época
    for (const name of ["Ana", " ana ", "Aná"]) {
      const busy: Busy[] = busyPros("a", name, [again, BIA]).map((pro) => ({ day: SAT, start: 540, end: 600, pro }));
      const opts = { ...base, busy, pros: [again, BIA] };
      expect(pickProfessional({ ...opts, pro: "novo", time: "09:00" })).toBeNull();
      expect(freeTimes({ ...opts, pro: "novo" })).not.toContain("09:00");
      expect(freeTimes({ ...opts, pro: "b" })).toContain("09:00");
    }
    // quem está no cadastro vale pelo id, mesmo que o nome tenha mudado ou exista outra igual
    expect(busyPros("a", "Bia", [ANA, BIA])).toEqual(["a"]);
    // saiu de vez: não ocupa as colegas; sem profissional, ocupa todas
    expect(busyPros("z", "Cris", [ANA, BIA])).toEqual(["z"]);
    expect(busyPros("z", null, [ANA, BIA])).toEqual(["z"]);
    expect(busyPros(null, null, [ANA, BIA])).toEqual([null]);
  });

  it("profissional que não atende no dia não tem horário", () => {
    expect(freeTimes({ ...base, pros: [{ id: "c", name: "Cris", days: [1] }], pro: "c" })).toEqual([]);
    expect(freeTimes({ ...base, pros: [{ id: "c", name: "Cris", days: [1] }] })).toEqual([]);
    expect(freeTimes({ ...base, pros: [ANA], pro: "zz" })).toEqual([]);
  });

  it("sem profissionais, a vaga é uma só", () => {
    expect(pickProfessional({ ...base, time: "09:00" })).toBe("none");
    expect(pickProfessional({ ...base, time: "09:10" })).toBeNull(); // fora do passo
    expect(pickProfessional({ ...base, time: "11:30" })).toBeNull(); // passa do meio-dia
    expect(pickProfessional({ ...base, busy: [{ day: SAT, start: 540, end: 570, pro: "velha" }], time: "09:00" })).toBeNull();
  });

  it("hoje, começa pelo menos 30 minutos depois de agora", () => {
    const sat910 = new Date("2026-12-19T12:10:00Z"); // sábado 09:10 em São Paulo
    expect(freeTimes({ ...base, now: sat910 })[0]).toBe("10:00");
    // dia que já passou não tem horário
    expect(freeTimes({ ...base, now: new Date("2026-12-20T13:00:00Z") })).toEqual([]);
  });

  it("intervalo que vira a madrugada vale até a meia-noite; 24 horas vale o dia todo", () => {
    const late = JSON.stringify({ "6": [["20:00", "02:00"]] });
    expect(freeTimes({ ...base, openingHours: late }).at(-1)).toBe("23:00");
    const allDay = JSON.stringify({ "6": [["00:00", "00:00"]] });
    const t = freeTimes({ ...base, openingHours: allDay, step: 60 });
    expect(t[0]).toBe("00:00");
    expect(t.at(-1)).toBe("23:00");
  });

  it("serviço mais longo que o turno não cabe", () => {
    expect(freeTimes({ ...base, minutes: 300 })).toEqual([]);
  });
});

describe("atendimento longo demais", () => {
  const hours = JSON.stringify({ "1": [["08:00", "12:00"], ["13:00", "18:00"]], "2": [["09:00", "15:00"]] });
  it("cabe no maior turno da semana", () => {
    expect(bookingTooLong(300, hours)).toBe(false);
    expect(bookingTooLong(360, hours)).toBe(false);
  });
  it("passa do maior turno", () => {
    expect(bookingTooLong(375, hours)).toBe(true);
  });
  it("loja aberta 24h ainda limita a 12h", () => {
    const allDay = JSON.stringify({ "1": [["00:00", "00:00"]] });
    expect(bookingTooLong(MAX_BOOKING_MINUTES, allDay)).toBe(false);
    expect(bookingTooLong(MAX_BOOKING_MINUTES + 15, allDay)).toBe(true);
  });
  it("sem duração nunca é longo demais", () => {
    expect(bookingTooLong(0, hours)).toBe(false);
  });
});
