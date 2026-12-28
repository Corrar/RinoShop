/** Cartão do horário marcado no pedido do cliente: o que dá para fazer e o que ele diz. */
import { describe, expect, it } from "vitest";
import { openDay, sameProfessional, servicesText, slotView, untilText, waitingSince } from "@/components/site/slot/view";

const tz = "America/Sao_Paulo" as const;
const at = (s: string) => new Date(`${s}-03:00`);
const now = at("2026-12-17T10:00:00");
const change = { until: at("2026-12-17T21:30:00").toISOString(), movesLeft: 3, hours: 12 };
const base = { slot: "2026-12-18|09:30", minutes: 60, status: "ACCEPTED", change, tz };

describe("dia e hora", () => {
  it("folhinha, dia por extenso e a hora em que termina", () => {
    expect(slotView(base, now)).toMatchObject({ day: "18", month: "dez", title: "Amanhã", hours: "09:30 às 10:30" });
    expect(slotView({ ...base, slot: "2026-12-21|09:00" }, now).title).toBe("Segunda, 21/12");
    expect(slotView({ ...base, slot: "2026-12-18|23:30" }, now).hours).toBe("23:30 às 00:30");
    expect(slotView({ ...base, minutes: null }, now).hours).toBe("às 09:30");
  });
  it("o prazo é lido no relógio da loja", () => {
    expect(untilText(change.until, now, tz)).toBe("hoje, às 21:30");
    expect(untilText(change.until, now, "America/Campo_Grande")).toBe("hoje, às 20:30");
  });
  it("serviços do pedido numa linha", () => {
    const i = (name: string, qty = 1) => ({ name, qty });
    expect(servicesText([i("Corte")])).toBe("Corte");
    expect(servicesText([i("Corte"), i("Barba", 2), i("Hidratação")])).toBe("Corte, 2x Barba e mais 1");
  });
});

describe("remarcar e cancelar", () => {
  it("no prazo: os dois, até o último minuto", () => {
    expect(slotView(base, now)).toMatchObject({ canMove: true, canCancel: true, contact: false, note: "Dá para mudar até hoje, às 21:30." });
    expect(slotView(base, at("2026-12-17T21:30:00")).canMove).toBe(true);
    expect(slotView({ ...base, status: "NEW" }, now)).toMatchObject({ canMove: true, canCancel: true });
  });
  it("prazo vencido: só a loja; o que ela ainda não aceitou continua cancelável", () => {
    const late = at("2026-12-17T21:30:01");
    expect(slotView(base, late)).toMatchObject({ canMove: false, canCancel: false, contact: true, note: "O prazo para mudar por aqui terminou. Para remarcar ou cancelar, fale com a loja." });
    expect(slotView({ ...base, status: "NEW" }, late)).toMatchObject({ canMove: false, canCancel: true, contact: true, note: "O prazo para remarcar por aqui terminou. Para trocar o horário, fale com a loja." });
  });
  it("sem trocas sobrando: só cancela", () => {
    expect(slotView({ ...base, change: { ...change, movesLeft: 0 } }, now)).toMatchObject({ canMove: false, canCancel: true, note: "Você já remarcou 3 vezes. Agora só dá para cancelar, até hoje, às 21:30." });
  });
  it("loja que não deixa mudar pelo app (ou Pix no meio)", () => {
    expect(slotView({ ...base, change: null }, now)).toMatchObject({ canMove: false, canCancel: false, contact: true, note: "Para remarcar ou cancelar, fale com a loja." });
    expect(slotView({ ...base, status: "NEW", change: undefined }, now)).toMatchObject({ canCancel: true, note: "Para trocar o horário, fale com a loja." });
  });
  it("atendimento que já começou, pronto ou passou: nada a mudar", () => {
    const quiet = { canMove: false, canCancel: false, contact: false, note: null };
    expect(slotView(base, at("2026-12-18T09:30:00"))).toMatchObject(quiet);
    expect(slotView({ ...base, status: "READY", change: null }, now)).toMatchObject(quiet);
  });
});

it("remarcou e voltou a esperar: a espera conta do novo horário", () => {
  const o = { createdAt: "2026-12-10T10:00:00.000Z", updatedAt: "2026-12-17T13:00:00.000Z" };
  expect(waitingSince({ ...o, change })).toEqual({ at: o.createdAt, moved: false });
  expect(waitingSince({ ...o, change: { ...change, movesLeft: 2 } })).toEqual({ at: o.updatedAt, moved: true });
  expect(waitingSince(o).moved).toBe(false);
});

describe("folha de remarcar", () => {
  const days = [
    { day: "2026-12-17", times: [] },
    { day: "2026-12-18", times: ["10:00"] },
    { day: "2026-12-19", times: ["09:00"] },
  ];
  it("abre no dia do horário de agora ou no primeiro com vaga; o tocado vale enquanto tiver vaga", () => {
    expect(openDay(days, null, "2026-12-19|09:30")).toBe("2026-12-19");
    expect(openDay(days, null, "2026-12-17|09:30")).toBe("2026-12-18");
    expect(openDay(days, "2026-12-18", "2026-12-19|09:30")).toBe("2026-12-18");
    expect(openDay(days, "2026-12-17", "2026-12-19|09:30")).toBe("2026-12-19");
    expect(openDay([days[0]], null, "2026-12-19|09:30")).toBeNull();
    expect(openDay(null, null, "2026-12-19|09:30")).toBeNull();
  });
  it("quem atende já vem escolhida, menos com nome repetido", () => {
    const pros = [{ id: "a", name: "Ana" }, { id: "b", name: "Bia" }];
    expect(sameProfessional(pros, "ana")).toBe("a");
    expect(sameProfessional(pros, "Carla")).toBeNull();
    expect(sameProfessional(pros, null)).toBeNull();
    expect(sameProfessional([...pros, { id: "c", name: "Ana" }], "Ana")).toBeNull();
  });
});
