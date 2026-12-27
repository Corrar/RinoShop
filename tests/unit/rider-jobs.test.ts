/** Trabalhos do app do motoboy: o que espera por ele, a agenda no relógio de cada loja, e os endereços do site e do app. */
import { describe, expect, it } from "vitest";
import { byDate, noJobsText, splitDays, type RiderDay } from "@/components/motoboy-app/jobs/days";
import { PLACES } from "@/lib/courier/places";
import { asksGoing } from "@/components/motoboy/text";
import type { DayView } from "@/lib/courier/deal-view";

const SP = "America/Sao_Paulo" as const;
const MS = "America/Campo_Grande" as const;
const NOW = "2027-01-09T18:00:00.000Z"; // sábado, 15h em SP, 14h em MS
const day = ({ can, ...more }: Partial<Omit<RiderDay, "can">> & { can?: Partial<DayView["can"]> } = {}): RiderDay => ({
  id: "d", start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z", when: "", stage: "BOOKED", open: true, goingAt: null, arrivedAt: null, doorOkAt: null, endedAt: null, openOrders: 0, courierGone: false, bike: null,
  settle: null, pay: null, unpaid: null, noShow: null, cancelled: null, replaceAsked: null, can: (can ?? {}) as DayView["can"], dealId: "c", storeName: "Loja X", address: "", route: null, phone: null, slug: null, tz: SP, ...more,
});

describe("endereços no site e no app", () => {
  it("no app, nada leva para fora dele", () => {
    const p = PLACES.app;
    for (const href of [p.deal("abc"), p.contract("abc"), p.job("x1y2"), p.jobs.href, p.deals.href, p.profile, p.defend, p.orders]) expect(href).toMatch(/^\/motoboy\//);
    expect([p.deal("abc"), p.contract("abc"), p.job("x1y2")]).toEqual(["/motoboy/trabalhos/combinado/abc", "/motoboy/trabalhos/combinado/abc/contrato", "/motoboy/trabalhos/vaga/x1y2"]);
  });
  it("no site, os links já mandados continuam os mesmos", () => {
    const p = PLACES.site;
    expect([p.deal("abc"), p.contract("abc"), p.job("x1y2"), p.jobs.href, p.deals.href, p.orders]).toEqual(["/motoboys/combinado/abc", "/motoboys/combinado/abc/contrato", "/m/x1y2", "/motoboys/meu", "/motoboys/meu?aba=combinados", undefined]);
  });
  it("o que vem do endereço não escapa da rota", () => expect(PLACES.app.deal("../../x?y")).toBe("/motoboy/trabalhos/combinado/..%2F..%2Fx%3Fy"));
});

describe("o que espera por ele", () => {
  it("'você vai?' só na véspera e no dia", () => {
    expect(asksGoing(day({ can: { going: true } }), NOW)).toBe(true);
    expect(asksGoing(day({ start: "2027-01-10T18:00:00.000Z", can: { going: true } }), NOW)).toBe(false);
    expect(asksGoing(day({ can: { going: false } }), NOW)).toBe(false);
  });
  it("separa pergunta, agenda e conta, em ordem de horário", () => {
    const days = [
      day({ id: "longe", start: "2027-01-20T21:00:00.000Z", can: { going: true } }),
      day({ id: "vai", can: { going: true } }),
      day({ id: "confirmado", goingAt: NOW, start: "2027-01-10T21:00:00.000Z" }),
      day({ id: "trabalhando", stage: "WORKING", start: "2027-01-09T15:00:00.000Z" }),
      day({ id: "conferir", stage: "SETTLE", start: "2027-01-08T21:00:00.000Z", can: { agree: true } }),
      day({ id: "receber", stage: "PAY", start: "2027-01-07T21:00:00.000Z", pay: { cents: 1000, late: false, dueAt: NOW, paidAt: null, receivedAt: null }, can: { received: true } }),
      day({ id: "pagou", stage: "PAY", start: "2027-01-06T21:00:00.000Z", pay: { cents: 1000, late: false, dueAt: NOW, paidAt: NOW, receivedAt: null }, can: { received: true } }),
      day({ id: "fechado", stage: "DONE", open: false }),
    ];
    const s = splitDays(days, NOW);
    expect(s.asks.map((d) => d.id)).toEqual(["pagou", "conferir", "vai"]);
    expect(s.agenda.map((d) => d.id)).toEqual(["trabalhando", "confirmado", "longe"]);
    expect(s.settling.map((d) => d.id)).toEqual(["receber"]);
  });
});

describe("agenda por dia", () => {
  it("hoje, amanhã e a data com o dia da semana", () => {
    const g = byDate([day({ id: "a" }), day({ id: "b", start: "2027-01-09T23:00:00.000Z" }), day({ id: "c", start: "2027-01-10T21:00:00.000Z" }), day({ id: "d", start: "2027-01-20T21:00:00.000Z" })], NOW);
    expect(g.map((x) => [x.title, x.days.map((d) => d.id)])).toEqual([["Hoje", ["a", "b"]], ["Amanhã", ["c"]], ["Quarta-feira, 20/01", ["d"]]]);
  });
  it("no relógio de cada loja: o mesmo instante é amanhã em SP e ainda hoje em MS", () => {
    const start = "2027-01-10T03:30:00.000Z"; // 0h30 de domingo em SP, 23h30 de sábado em MS
    expect(byDate([day({ start, tz: MS }), day({ start, tz: SP })], NOW).map((x) => x.title)).toEqual(["Hoje", "Amanhã"]);
  });
  it("o dia que começou ontem e ainda não acabou é de agora", () => {
    expect(byDate([day({ stage: "WORKING", start: "2027-01-08T23:00:00.000Z", end: "2027-01-09T19:00:00.000Z" })], NOW)[0].title).toBe("Agora");
  });
});

describe("lista de vagas vazia", () => {
  const x = { mode: "ON", abroad: false, key: "APPROVED", cities: ["Rinópolis", "Piacatu"], some: false } as const;
  const text = (more: Partial<Omit<Parameters<typeof noJobsText>[0], "cities">> = {}) => noJobsText({ ...x, cities: [...x.cities], ...more });
  it("rede fechada, cidade fechada ou cadastro parado não parecem falta de vaga", () => {
    expect(text({ mode: "SIGNUP" })).toBe("As vagas ainda não abriram. Por enquanto, a rede só recebe cadastros.");
    expect(text({ mode: "OFF" })).toMatch(/desligada/);
    expect(text({ key: "FIX" })).toMatch(/quando você mandar o cadastro/);
    expect(text({ key: "PAUSED" })).toMatch(/enquanto seu cadastro/);
    expect(text({ abroad: true })).toBe("A rede ainda não abriu em Rinópolis e Piacatu.");
    expect(text()).toBe("Nenhuma vaga aberta em Rinópolis e Piacatu agora.");
    expect(text({ some: true })).toMatch(/^Nenhuma outra vaga/);
  });
});
