/** Dia, Semana, Mês e Lista da agenda da loja: endereço, período buscado, colunas e blocos de cada visão. */
import { describe, expect, it } from "vitest";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { blocksToOpen, dayClosed, type AgendaBlock, type BoardDay } from "@/lib/agenda-board";
import { agendaHref, clashes, dayColumns, dayEvents, dayNotes, daysHave, hourHeight, isNote, listDays, miniDay, miniItems, miniOff, periodTitle, readAgendaView, stepPeriod, suggestStart, viewRange, weekAway, weekEvents } from "@/lib/agenda-views";

const TODAY = "2026-12-28";
const TUE = "2026-12-29";
const ANA = { id: "ana", name: "Ana", days: [1, 2, 3, 4, 5] };
const BIA = { id: "bia", name: "Bia", days: [2, 6] };
let n = 0;
const block = (over: Partial<AgendaBlock> = {}): AgendaBlock => ({ id: `b${++n}`, day: TUE, endDay: TUE, start: 0, end: 1440, proId: null, note: "", ...over });
const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({
  kind: "order", id: `i${++n}`, orderId: "p", enrollmentId: null, clientId: null, number: 1, day: TUE, time: "09:00", minutes: 60, name: "Lívia Ramos", phone: "18990000000",
  services: "Manicure", proId: null, proName: null, status: "ACCEPTED", reminded: false, canNotify: false, remindText: "Oi", ...over,
});
const day = (over: Partial<BoardDay> = {}): BoardDay => ({ day: TUE, open: [[540, 720]], step: 30, pros: [], items: [], blocks: [], ...over });
const look = { now: new Date("2026-12-28T12:00:00Z"), tz: "America/Sao_Paulo" as const, tones: { ana: 1 as const, bia: 2 as const }, plain: 5 as const };

describe("endereço", () => {
  it("sem nada, o Dia de hoje; o endereço antigo (?dia=) abre o Dia", () => {
    expect(readAgendaView({}, TODAY)).toEqual({ view: "dia", day: TODAY });
    expect(readAgendaView({ dia: TUE }, TODAY)).toEqual({ view: "dia", day: TUE });
    expect(readAgendaView({ ver: "mes", dia: "2027-02-10" }, TODAY)).toEqual({ view: "mes", day: "2027-02-10" });
  });
  it("valor torto, repetido ou longe demais volta para hoje", () => {
    expect(readAgendaView({ ver: "ano", dia: "2026-02-30" }, TODAY)).toEqual({ view: "dia", day: TODAY });
    expect(readAgendaView({ ver: ["mes", "dia"], dia: [TUE, TUE] }, TODAY)).toEqual({ view: "dia", day: TODAY });
    expect(readAgendaView({ dia: "2031-01-01" }, TODAY).day).toBe(TODAY);
    expect(readAgendaView({ dia: "2020-01-01" }, TODAY).day).toBe(TODAY);
  });
  it("só leva o que não é o normal", () => {
    expect(agendaHref({ view: "dia", day: TODAY, pro: null }, TODAY)).toBe("/painel/agenda");
    expect(agendaHref({ view: "semana", day: TUE, pro: "ana" }, TODAY)).toBe("/painel/agenda?ver=semana&dia=2026-12-29&quem=ana");
  });
});

describe("período", () => {
  it("busca com limite: o mês em semanas inteiras, a semana que serve aos dois tamanhos de tela, 14 dias na lista", () => {
    expect(viewRange("mes", TUE)).toEqual({ from: "2026-11-29", days: 35 });
    expect(viewRange("dia", TUE)).toEqual({ from: "2026-11-29", days: 35 });
    expect(viewRange("semana", TUE)).toEqual({ from: "2026-12-27", days: 7 });
    // sexta: os 3 dias do celular passam do sábado, virando o ano
    expect(viewRange("semana", "2027-01-01")).toEqual({ from: "2026-12-27", days: 8 });
    expect(viewRange("lista", TUE)).toEqual({ from: TUE, days: 14 });
    for (let m = 1; m <= 12; m++) expect(viewRange("mes", `2027-${String(m).padStart(2, "0")}-15`).days).toBeLessThanOrEqual(42);
  });
  it("as setas andam um dia, 3 ou 7 dias, um mês ou 14 dias, e param em 1 ano", () => {
    expect(stepPeriod("dia", "2026-12-31", 1, false, TODAY)).toBe("2027-01-01");
    expect(stepPeriod("semana", TUE, 1, false, TODAY)).toBe("2027-01-01");
    expect(stepPeriod("semana", TUE, -1, true, TODAY)).toBe("2026-12-22");
    expect(stepPeriod("mes", "2027-01-31", 1, false, TODAY)).toBe("2027-02-28");
    expect(stepPeriod("lista", TUE, 1, false, TODAY)).toBe("2027-01-12");
    expect(stepPeriod("dia", "2027-12-28", 1, false, TODAY)).toBeNull();
  });
  it("título", () => {
    expect(periodTitle("dia", TODAY, TODAY, false)).toBe("Hoje, 28 de dez");
    expect(periodTitle("dia", "2026-12-30", TODAY, false)).toBe("Qua, 30 de dez");
    expect(periodTitle("semana", TUE, TODAY, false)).toBe("29 a 31 de dezembro");
    expect(periodTitle("semana", TUE, TODAY, true)).toBe("27 de dez a 2 de jan");
    expect(periodTitle("mes", TUE, TODAY, false)).toBe("Dezembro de 2026");
  });
});

describe("Dia", () => {
  it("uma coluna por quem atende; quem está de folga só aparece se tiver alguém marcado", () => {
    const wed = "2026-12-30";
    expect(dayColumns(day({ pros: [ANA, BIA] }), null).map((c) => c.id)).toEqual(["ana", "bia"]);
    expect(dayColumns(day({ day: wed, pros: [ANA, BIA] }), null).map((c) => c.id)).toEqual(["ana"]);
    const odd = dayColumns(day({ day: wed, pros: [ANA, BIA], items: [item({ day: wed, proId: "bia" })] }), null);
    expect(odd.map((c) => [c.id, c.open.length])).toEqual([["ana", 1], ["bia", 0]]);
    expect(dayColumns(day({ pros: [ANA, BIA] }), "bia").map((c) => c.id)).toEqual(["bia"]);
    expect(dayColumns(day(), null)).toMatchObject([{ id: "loja", pro: null, open: [[540, 720]] }]);
    // ninguém trabalha no dia: a coluna existe, sem horário
    expect(dayColumns(day({ day: "2026-12-27", pros: [ANA, BIA] }), null)).toMatchObject([{ id: "loja", open: [] }]);
  });
  it("sem profissional e bloqueio da loja vão em todas; o de uma pessoa, só nela", () => {
    const d = day({ pros: [ANA, BIA], items: [item({ id: "a", proId: "ana" }), item({ id: "todas" })], blocks: [block({ id: "loja" }), block({ id: "so-bia", proId: "bia" }), block({ id: "saiu", proId: "x" })] });
    const got = Object.fromEntries(dayEvents(d, null, look).map((e) => [e.id, e.columns]));
    expect(got).toEqual({ a: ["ana"], todas: ["ana", "bia"], loja: ["ana", "bia"], "so-bia": ["bia"] });
  });
  it("o bloco leva a cor da pessoa, a situação e a hora", () => {
    const [e] = dayEvents(day({ pros: [ANA, BIA], items: [item({ proId: "bia", time: "10:15", minutes: 15, status: "NEW" })] }), null, look);
    expect(e).toMatchObject({ kind: "item", title: "Lívia Ramos", text: "Manicure", tone: 2, start: 615, end: 630, state: "wait", stateText: "Esperando você" });
    expect(dayEvents(day({ items: [item()] }), null, { ...look, tones: {} })[0].tone).toBe(5);
    expect(dayEvents(day({ blocks: [block()] }), null, look)[0]).toMatchObject({ kind: "block", title: "Bloqueado", tone: 8 });
  });
  it("com equipe, quem está sem profissional fica neutro: a cor da loja pode ser igual à de alguém", () => {
    const d = day({ pros: [ANA, BIA], items: [item()] });
    expect(dayEvents(d, null, look).map((e) => e.tone)).toEqual([8]);
    expect(dayEvents(day({ items: [item()] }), null, { ...look, tones: {} })[0].tone).toBe(5);
  });
  it("compromisso anotado tem a cor de quem atende e divide a coluna com quem está marcado", () => {
    const note = block({ proId: "bia", start: 600, end: 660, note: "Joana, unha em gel" });
    expect(dayEvents(day({ pros: [ANA, BIA], blocks: [note] }), null, look)[0]).toMatchObject({ kind: "note", title: "Joana, unha em gel", tone: 2, back: false });
    expect(dayEvents(day({ blocks: [{ ...note, proId: null }] }), null, { ...look, tones: {} })[0]).toMatchObject({ kind: "note", tone: 5 });
    // sem nome, dia inteiro ou vários dias continua sendo bloqueio
    expect([block({ start: 600, end: 660 }), block({ note: "Folga" }), block({ endDay: "2026-12-31", start: 720, end: 780, note: "Almoço" })].map(isNote)).toEqual([false, false, false]);
    expect(dayNotes(day({ pros: [ANA, BIA], blocks: [note, block()] }), "ana")).toEqual([]);
    expect(dayNotes(day({ pros: [ANA, BIA], blocks: [note, block()] }), null)).toEqual([note]);
  });
  it("a hora cresce até o atendimento mais curto caber sem empurrar o vizinho", () => {
    expect(hourHeight([day()])).toBe(64);
    expect(hourHeight([day({ step: 15 })])).toBe(96);
    expect(hourHeight([day({ items: [item({ minutes: 15 })] })])).toBe(96);
    expect(hourHeight([day({ items: [item({ minutes: 5 })] })])).toBe(144);
  });
});

describe("Semana", () => {
  it("cada dia é uma coluna e diz de quem é; férias viram um bloqueio só, em vários dias", () => {
    const trip = block({ day: TUE, endDay: "2026-12-31", note: "Férias" });
    const list = [day({ pros: [ANA, BIA], items: [item({ proId: "ana", proName: "Ana" })], blocks: [trip] }), day({ day: "2026-12-30", pros: [ANA, BIA], blocks: [trip] })];
    const events = weekEvents(list, null, look);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ columns: [TUE], text: "Ana · Manicure" });
    expect(events[1]).toMatchObject({ id: trip.id, columns: [TUE, "2026-12-30"] });
  });
  it("folga do dia inteiro de uma pessoa vai para o alto, sem cortar a coluna no meio", () => {
    const d = day({ pros: [ANA, BIA], blocks: [block({ proId: "ana" }), block({ id: "dentista", proId: "bia", start: 600, end: 660, note: "Dentista" })] });
    expect(weekAway(d, null)).toEqual(["Ana"]);
    expect(weekEvents([d], null, look).map((e) => e.id)).toEqual(["dentista"]);
    expect(weekAway(d, "ana")).toEqual([]);
    expect(weekEvents([d], "ana", look)).toHaveLength(1);
    // o de uma pessoa divide a coluna com as outras; o da loja (ou da pessoa filtrada) fica por baixo
    expect(weekEvents([d], null, look)[0].back).toBe(false);
    expect(weekEvents([d], "bia", look)[0].back).toBe(false);
    expect(weekEvents([day({ pros: [ANA, BIA], blocks: [block({ proId: "bia", start: 600, end: 660 })] })], "bia", look)[0].back).toBe(true);
    expect(weekEvents([day({ pros: [ANA, BIA], blocks: [block()] })], null, look)[0].back).toBe(true);
  });
});

describe("Mês", () => {
  it("resumo pequeno do dia, com folga da loja e de cada pessoa", () => {
    const m = miniDay(day({ pros: [ANA, BIA], items: [item({ proId: "ana", status: "COMPLETED" })], blocks: [block({ proId: "bia" })] }));
    expect(m.items).toEqual([{ t: "09:00", n: "Lívia", p: "ana", done: true }]);
    expect(miniOff(m, null)).toBeNull();
    // o que a loja anotou por fora também aparece no mês, na ordem da hora
    const noted = miniDay(day({ pros: [ANA, BIA], items: [item({ proId: "ana", time: "11:00" })], blocks: [block({ proId: "bia", start: 600, end: 660, note: "Joana, unha em gel" }), block({ proId: "x", start: 600, end: 660, note: "Saiu" })] }));
    expect(noted.items).toEqual([{ t: "10:00", n: "Joana", p: "bia", note: true }, { t: "11:00", n: "Lívia", p: "ana" }]);
    expect(miniItems(noted, "ana").map((i) => i.n)).toEqual(["Lívia"]);
    expect(miniOff(m, "bia")).toBe("Folga");
    expect(miniOff(miniDay(day({ open: [] })), null)).toBe("Fechado");
    expect(miniOff(miniDay(day({ blocks: [block()] })), null)).toBe("Folga");
    expect(miniOff(miniDay(day({ day: "2026-12-30", pros: [ANA, BIA] })), "bia")).toBe("Folga");
  });
});

describe("Lista", () => {
  it("só dias com alguma coisa; férias aparecem uma vez", () => {
    const trip = block({ day: TUE, endDay: "2026-12-31" });
    const list = [day({ blocks: [trip] }), day({ day: "2026-12-30", blocks: [trip] }), day({ day: "2026-12-31", blocks: [trip], items: [item({ day: "2026-12-31" })] })];
    expect(listDays(list, null).map((d) => [d.day, d.rows.length])).toEqual([[TUE, 1], ["2026-12-31", 1]]);
  });
  it("em ordem de hora, com o bloqueio pequeno junto, e só da pessoa escolhida", () => {
    const d = day({ pros: [ANA, BIA], items: [item({ id: "x", time: "10:00", proId: "ana" }), item({ id: "y", time: "09:00", proId: "bia" })], blocks: [block({ id: "z", start: 570, end: 600, proId: "ana" })] });
    expect(listDays([d], null)[0].rows.map((r) => (r.item ?? r.block)!.id)).toEqual(["y", "z", "x"]);
    expect(listDays([d], "ana")[0].rows.map((r) => (r.item ?? r.block)!.id)).toEqual(["z", "x"]);
  });
});

describe("novo compromisso", () => {
  it("sugere o primeiro horário livre, no passo da loja", () => {
    expect(suggestStart(day({ items: [item()] }), null, 0)).toBe(600);
    expect(suggestStart(day(), null, 605)).toBe(630);
    // com equipe, basta uma pessoa livre
    expect(suggestStart(day({ pros: [ANA, BIA], items: [item({ proId: "ana" })] }), null, 0)).toBe(540);
    expect(suggestStart(day({ pros: [ANA, BIA], items: [item({ proId: "ana" })] }), "ana", 0)).toBe(600);
    expect(suggestStart(day({ blocks: [block()] }), null, 0)).toBeNull();
    expect(suggestStart(day({ open: [] }), null, 0)).toBeNull();
  });
  it("avisa quem já está nessa hora, com a mesma pessoa", () => {
    const joana = block({ proId: "bia", start: 600, end: 660, note: "Joana" });
    const d = day({ pros: [ANA, BIA], items: [item({ name: "Lívia", proId: "ana" }), item({ name: "Foi", proId: "ana", status: "COMPLETED" })], blocks: [joana, block()] });
    const at = (start: number, end: number, proId: string | null) => ({ start, end, proId });
    expect(clashes(d, at(570, 630, "ana"))).toEqual(["Lívia"]);
    expect(clashes(d, at(570, 630, null))).toEqual(["Lívia", "Joana"]);
    // encostar não é cruzar, e o próprio compromisso não conta
    expect(clashes(d, at(600, 660, "ana"))).toEqual([]);
    expect(clashes(d, at(600, 660, "bia"), joana.id)).toEqual([]);
  });
  it("sabe se o dia já foi buscado", () => {
    expect(daysHave([day()], TUE)?.day).toBe(TUE);
    expect(daysHave([day()], TODAY)).toBeUndefined();
  });
});

describe("aula que se repete na agenda", () => {
  const turma = (over: Partial<AgendaBlock> = {}) => block({ id: "turma:t1", start: 600, end: 660, proId: "ana", note: "Inglês, Básico 1", fixed: { kind: "class", href: "/painel/produtos/p1#turmas" }, ...over });
  it("aparece na cor do professor, dizendo que é turma ou de toda semana", () => {
    const [e] = dayEvents(day({ pros: [ANA, BIA], blocks: [turma()] }), null, look);
    expect(e).toMatchObject({ kind: "note", title: "Inglês, Básico 1", text: "Turma", tone: 1, columns: ["ana"], fixed: true });
    expect(dayEvents(day({ blocks: [block({ start: 600, end: 660, note: "Dentista" })] }), null, look)[0].fixed).toBe(false);
    expect(dayEvents(day({ blocks: [turma({ proId: null, fixed: { kind: "weekly", href: "/x" } })] }), null, look)[0].text).toBe("Toda semana");
    expect(weekEvents([day({ pros: [ANA, BIA], blocks: [turma()] })], null, look)[0]).toMatchObject({ kind: "note", text: "Ana · Turma" });
  });
  it("em dia de folga do professor na agenda, a turma dele ainda aparece no Dia", () => {
    const wed = "2026-12-30";
    const d = day({ day: wed, pros: [ANA, BIA], blocks: [turma({ day: wed, endDay: wed, proId: "bia" })] });
    expect(dayColumns(d, null).map((c) => [c.id, c.open.length])).toEqual([["ana", 1], ["bia", 0]]);
    expect(dayEvents(d, null, look)).toMatchObject([{ title: "Inglês, Básico 1", columns: ["bia"], tone: 2 }]);
    expect(dayColumns(d, "bia").map((c) => c.id)).toEqual(["bia"]);
    // férias dela não abrem coluna
    expect(dayColumns(day({ day: wed, pros: [ANA, BIA], blocks: [block({ day: wed, endDay: wed, proId: "bia", note: "Férias" })] }), null).map((c) => c.id)).toEqual(["ana"]);
  });
  it("não fecha o dia nem sai em Abrir o dia: só muda onde foi cadastrada", () => {
    const cheio = turma({ start: 0, end: 1440, proId: null });
    expect(dayClosed(day({ blocks: [cheio] }), null)).toBe(false);
    const folga = block({ start: 0, end: 1440 });
    expect(blocksToOpen(day({ blocks: [cheio, folga] }), null)).toEqual([folga]);
    expect(isNote(cheio)).toBe(true);
  });
});
