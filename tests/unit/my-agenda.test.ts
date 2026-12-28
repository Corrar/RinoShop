/** Minha agenda do cliente: ordem, o que já passou, o próximo e os textos, sempre no relógio de cada loja. */
import { describe, expect, it } from "vitest";
import { againHref, byDay, chipTime, hoursText, isOver, myEvents, myHours, nextHint, orderHref, soonText, splitAgenda, startsAt, stateOf, todayFor, readMyView, weekStart, type MyAgendaItem } from "@/lib/my-agenda";

const SP = "America/Sao_Paulo" as const;
const MS = "America/Campo_Grande" as const;
const store = { id: "s1", slug: "studio-exemplo", name: "Studio Exemplo", logoUrl: null, brandColor: "#DE48AD", address: "Rua A, 1", open: true };
const item = (o: Partial<MyAgendaItem> = {}): MyAgendaItem => ({ orderId: "o1", enrollmentId: null, day: "2026-12-30", time: "11:00", period: null, minutes: 60, tz: SP, store, services: "Manicure", productId: "p1", lines: 1, professional: "Ana", status: "ACCEPTED", mode: "PICKUP", ...o });
const at = (s: string, zone = "-03:00") => new Date(`${s}${zone}`);

describe("já passou?", () => {
  it("vale até a hora em que o atendimento termina, no relógio da loja", () => {
    expect(isOver(item(), at("2026-12-30T11:59:00"))).toBe(false);
    expect(isOver(item(), at("2026-12-30T12:00:00"))).toBe(true);
    // 11:00 em Mato Grosso do Sul são 12:00 em Brasília
    expect(isOver(item({ tz: MS }), at("2026-12-30T12:30:00"))).toBe(false);
    expect(isOver(item({ tz: MS }), at("2026-12-30T13:00:00"))).toBe(true);
  });
  it("atendimento que atravessa a virada do ano", () => {
    const late = item({ day: "2026-12-31", time: "23:30", minutes: 90 });
    expect(isOver(late, at("2027-01-01T00:59:00"))).toBe(false);
    expect(isOver(late, at("2027-01-01T01:00:00"))).toBe(true);
    expect(hoursText(late)).toBe("23:30 às 01:00");
  });
  it("só período: até o período acabar; concluído já é passado, mesmo antes da hora", () => {
    const tarde = item({ time: null, minutes: null, period: "AFTERNOON" });
    expect(isOver(tarde, at("2026-12-30T17:59:00"))).toBe(false);
    expect(isOver(tarde, at("2026-12-30T18:00:00"))).toBe(true);
    expect(isOver(item({ status: "COMPLETED" }), at("2026-12-29T09:00:00"))).toBe(true);
  });
});

describe("ordem e grupos", () => {
  const now = at("2026-12-29T09:00:00");
  const list = [
    item({ orderId: "ano-novo", day: "2027-01-02", time: "08:00" }),
    item({ orderId: "ms", time: "10:30", tz: MS }),
    item({ orderId: "sp" }),
    item({ orderId: "velho", day: "2026-11-05" }),
    item({ orderId: "ontem", day: "2026-12-28" }),
  ];
  it("o próximo é o primeiro que ainda não acabou; os passados vêm do mais novo ao mais antigo", () => {
    const s = splitAgenda(list, now);
    expect(s.next?.orderId).toBe("sp");
    // 10:30 em MS são 11:30 em Brasília: depois do de 11:00
    expect(s.upcoming.map((i) => i.orderId)).toEqual(["sp", "ms", "ano-novo"]);
    expect(s.past.map((i) => i.orderId)).toEqual(["ontem", "velho"]);
    expect(splitAgenda([], now)).toEqual({ next: null, upcoming: [], past: [] });
  });
  it("um grupo por dia, no dia da loja", () => {
    expect(byDay(splitAgenda(list, now).upcoming).map((g) => [g.day, g.items.length])).toEqual([["2026-12-30", 2], ["2027-01-02", 1]]);
  });
  it("início em ms: período começa na hora do período", () => {
    expect(startsAt(item({ tz: MS }))).toBe(at("2026-12-30T11:00:00", "-04:00").getTime());
    expect(startsAt(item({ time: null, period: "AFTERNOON" }))).toBe(at("2026-12-30T13:00:00").getTime());
  });
  it("hoje é o da loja do próximo horário; sem nenhum, o de Brasília", () => {
    const midnight = at("2027-01-01T00:30:00");
    expect(todayFor([item({ tz: MS, day: "2027-01-03" })], midnight)).toBe("2026-12-31");
    expect(todayFor([], midnight)).toBe("2027-01-01");
  });
});

describe("textos", () => {
  it("horas ou período", () => {
    expect(hoursText(item())).toBe("11:00 às 12:00");
    expect(hoursText(item({ time: null, minutes: null, period: "MORNING" }))).toBe("De manhã");
    expect(hoursText(item({ time: null, minutes: null, period: "ANY" }))).toBe("Em qualquer horário");
  });
  it("faltando até 2 horas, diz quanto; durante, diz Agora", () => {
    expect(soonText(item(), at("2026-12-30T08:59:00"))).toBeNull();
    expect(soonText(item(), at("2026-12-30T09:00:00"))).toBe("em 2h");
    expect(soonText(item(), at("2026-12-30T10:15:20"))).toBe("em 45 min");
    expect(soonText(item(), at("2026-12-30T11:00:00"))).toBe("Agora");
    expect(soonText(item(), at("2026-12-30T12:00:00"))).toBeNull();
    expect(soonText(item({ time: null, period: "MORNING" }), at("2026-12-30T07:30:00"))).toBeNull();
  });
  it("situação só quando não é confirmado", () => {
    const now = at("2026-12-29T09:00:00");
    const after = at("2027-01-05T09:00:00");
    expect(stateOf(item(), now)).toBeNull();
    expect(stateOf(item({ status: "NEW" }), now)).toEqual({ text: "A confirmar", tone: "wait" });
    expect(stateOf(item({ status: "NEW" }), after)).toEqual({ text: "Sem resposta da loja", tone: "quiet" });
    expect(stateOf(item({ status: "READY", mode: "DELIVERY" }), now)).toEqual({ text: "Profissional a caminho", tone: "ok" });
    expect(stateOf(item({ status: "COMPLETED" }), after)).toEqual({ text: "Concluído", tone: "quiet" });
    expect(stateOf(item(), after)).toBeNull();
  });
  it("a linha de Meus pedidos e do Perfil", () => {
    expect(nextHint([item()], at("2026-12-29T09:00:00"))).toBe("Amanhã, às 11:00 · Studio Exemplo");
    expect(nextHint([item()], at("2027-01-29T09:00:00"))).toBe("Nenhum horário marcado");
  });
});

describe("para onde o toque leva", () => {
  it("pedido do aparelho leva a chave dele; o da conta, não", () => {
    expect(orderHref(item(), null)).toBe("/pedido/o1");
    expect(orderHref(item(), "a b")).toBe("/pedido/o1?t=a%20b");
  });
  it("aula abre a matrícula dela, e não oferece marcar de novo", () => {
    const aula = item({ orderId: "aula1", enrollmentId: "m1", productId: null });
    expect(orderHref(aula, null)).toBe("/matricula/m1");
    expect(orderHref(aula, "a b")).toBe("/matricula/m1?t=a%20b");
    expect([againHref(aula, true), againHref(aula, false)]).toEqual([null, null]);
  });
  it("marcar de novo: um serviço abre nele; vários voltam à sacola, só na conta; loja fora do ar, nada", () => {
    expect(againHref(item(), true)).toBe("/loja/studio-exemplo?produto=p1");
    expect(againHref(item({ lines: 2 }), true)).toBe("/loja/studio-exemplo?pedido=o1");
    expect(againHref(item({ lines: 2 }), false)).toBe("/loja/studio-exemplo?produto=p1");
    expect(againHref(item({ productId: null }), false)).toBe("/loja/studio-exemplo");
    expect(againHref(item({ store: { ...store, open: false } }), true)).toBeNull();
  });
});

describe("mês e semana", () => {
  const now = at("2026-12-30T11:30:00");
  const events = (list: MyAgendaItem[]) => myEvents(list, { s1: 6 }, now);
  it("o bloco tem o tamanho da duração, a cor da loja e a situação", () => {
    expect(events([item()])).toEqual([{ id: "o1", columns: ["2026-12-30"], kind: "item", title: "Manicure", text: "Studio Exemplo", tone: 6, start: 660, end: 720, state: "now", stateText: "Agora" }]);
    expect(events([item({ status: "NEW", day: "2026-12-31" })])[0]).toMatchObject({ state: "wait", stateText: "A confirmar" });
    expect(events([item({ day: "2026-12-31" })])[0]).toMatchObject({ state: "ok", stateText: undefined });
    expect(events([item({ day: "2026-12-29" })])[0].state).toBe("done");
    // em MS ainda são 10:30
    expect(events([item({ tz: MS })])[0].state).toBe("ok");
  });
  it("passa da meia-noite: o bloco para no fim do dia, e as horas da tela chegam lá", () => {
    const late = events([item({ time: "23:30", minutes: 90 })]);
    expect(late[0]).toMatchObject({ start: 1410, end: 1440 });
    expect(myHours(late)).toEqual([480, 1440]);
    expect(myHours([])).toEqual([480, 1140]);
    expect(myHours(events([item({ time: "06:45" })]))).toEqual([360, 1140]);
  });
  it("sem hora marcada não vira bloco; a etiqueta diz o período", () => {
    const tarde = item({ time: null, minutes: null, period: "AFTERNOON" });
    expect(events([tarde])).toEqual([]);
    expect([item(), tarde, item({ time: null, period: "ANY" })].map(chipTime)).toEqual(["11:00", "Tarde", "Dia"]);
  });
  it("a semana abre em hoje, ou no dia do próximo horário quando ele está longe", () => {
    expect(weekStart(null, "2026-12-30", 3)).toBe("2026-12-30");
    expect(weekStart(item({ day: "2027-01-01" }), "2026-12-30", 3)).toBe("2026-12-30");
    expect(weekStart(item({ day: "2027-01-02" }), "2026-12-30", 3)).toBe("2027-01-02");
  });
  it("endereço estranho abre o mês", () => {
    expect(["semana", "lista", "x", undefined, ["lista"]].map(readMyView)).toEqual(["semana", "lista", "mes", "mes", "mes"]);
  });
});
