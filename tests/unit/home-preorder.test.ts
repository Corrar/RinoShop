/** Início de quem faz por encomenda: o que sai em cada dia, o que falta fazer e a soma do que preparar. Pessoas inventadas. */
import { describe, expect, it } from "vitest";
import { dueOf, preorderView, todoOf, type PreorderSource } from "@/lib/home/preorder-lead";

const tz = "America/Sao_Paulo" as const;
/** quarta */
const today = "2026-12-30";
let n = 0;
const line = (name: string, qty = 1, more: object = {}) => ({ productId: name, name, qty, unitPrice: 100, note: "", options: [], ...more });
const order = (over: Partial<PreorderSource> = {}): PreorderSource => ({
  id: `p${++n}`, customerName: "Ana Prado", status: "ACCEPTED", mode: "PICKUP", acceptedAt: new Date("2026-12-28T15:00:00Z"), createdAt: new Date("2026-12-28T14:00:00Z"),
  etaMinutes: null, leadTimeDays: null, preferredSlot: null, items: [line("Bolo de cenoura")], imageUrl: null, ...over,
});
/** encomenda aceita em 28/12 com prazo de `d` dias */
const due = (d: number, over: Partial<PreorderSource> = {}) => order({ leadTimeDays: d, etaMinutes: d * 1440, ...over });
const view = (list: PreorderSource[], discreet = false) => preorderView(list, { today, tz, discreet });

describe("para quando é", () => {
  it("encomenda: aceite mais o prazo da loja, só o dia, porque a hora ninguém combinou", () => {
    expect(dueOf(due(2), tz)).toEqual({ day: today, time: null });
  });
  it("agendado: o dia e a hora que o cliente escolheu; período não vira hora", () => {
    expect(dueOf(order({ preferredSlot: "2026-12-31|15:30" }), tz)).toEqual({ day: "2026-12-31", time: "15:30" });
    expect(dueOf(order({ preferredSlot: "2026-12-31|AFTERNOON" }), tz)).toEqual({ day: "2026-12-31", time: null });
  });
  it("pronta entrega: a previsão do aceite, no relógio da cidade da loja", () => {
    const o = order({ acceptedAt: new Date("2026-12-30T12:00:00Z"), etaMinutes: 40 });
    expect(dueOf(o, tz)).toEqual({ day: today, time: "09:40" });
    expect(dueOf(o, "America/Campo_Grande")).toEqual({ day: today, time: "08:40" });
    expect(dueOf(order({ acceptedAt: new Date("2026-12-31T01:00:00Z") }), tz)).toEqual({ day: today, time: null });
  });
});

describe("os dias", () => {
  it("antes de hoje, hoje, amanhã e o dia pelo nome; os números contam hoje (com o que atrasou), amanhã e sete dias", () => {
    const v = view([due(4), due(3), due(2), due(1), due(20)]);
    expect(v.groups.map((g) => g.title)).toEqual(["Antes de hoje", "Hoje", "Amanhã", "Sexta, 1 de janeiro"]); // dia 17 passa dos sete dias e das quatro linhas: fica em "Ver todas"
    expect([v.today, v.tomorrow, v.week]).toEqual([2, 1, 4]);
  });
  it("no dia, pela hora; sem hora fica depois, e o que falta fazer antes do pronto", () => {
    const v = view([due(2, { customerName: "Pronta", status: "READY" }), due(2, { customerName: "Sem hora" }), order({ customerName: "Tarde", preferredSlot: `${today}|16:00` }), order({ customerName: "Cedo", preferredSlot: `${today}|10:00` })]);
    expect(v.groups[0].rows.map((r) => [r.name, r.time, r.state])).toEqual([["Cedo", "10:00", "todo"], ["Tarde", "16:00", "todo"], ["Sem hora", null, "todo"], ["Pronta", null, "ready"]]);
  });
  it("só hoje e atrasado pedem para fazer; o de outro dia fica quieto", () => {
    const v = view([due(1), due(2), due(3)]);
    expect(v.groups.map((g) => g.rows[0].state)).toEqual(["late", "todo", "later"]);
  });
  it("entrega que já saiu não é mais trabalho: fora da lista e dos números", () => {
    const v = view([due(2, { status: "READY", mode: "DELIVERY" })]);
    expect(v).toMatchObject({ groups: [], today: 0, week: 0 });
  });
  it("lista curta: quatro à vista, e o resto da semana a um toque: nenhum dia some", () => {
    const v = view([...Array.from({ length: 5 }, () => due(1)), ...Array.from({ length: 9 }, () => due(2)), due(3), due(8), due(9)]);
    expect(v.groups.map((g) => [g.title, g.total, g.first, g.rows.length])).toEqual([["Antes de hoje", 5, 2, 5], ["Hoje", 9, 2, 9], ["Amanhã", 1, 0, 1], ["Terça, 5 de janeiro", 1, 0, 1]]);
  });
  it("esquecidas aos milhares: cem na tela, com o total de verdade, e a que falta fazer antes da pronta", () => {
    const v = view([...Array.from({ length: 150 }, () => due(1, { status: "READY" })), due(1, { customerName: "Lara Nunes" })]);
    expect(v.groups[0]).toMatchObject({ total: 151, first: 2 });
    expect(v.groups[0].rows).toHaveLength(100);
    expect(v.groups[0].rows[0]).toMatchObject({ name: "Lara Nunes", state: "late" });
  });
  it("a atrasada entra em Hoje e na semana, com alerta; a pronta não atrasou, mas conta porque está na lista", () => {
    expect(view([due(1), due(2), due(3)])).toMatchObject({ today: 2, tomorrow: 1, week: 3, late: true, pending: true });
    expect(view([due(1, { status: "READY" }), due(2, { status: "READY" })])).toMatchObject({ today: 2, week: 2, late: false, pending: false });
    expect(view([due(2)])).toMatchObject({ late: false, pending: true });
    expect(view([due(3)])).toMatchObject({ late: false, pending: false });
  });
  it("saúde: só nome e hora", () => {
    const [row] = view([due(2), due(2)], true).groups[0].rows;
    expect(row).toMatchObject({ name: "Ana Prado", items: "", imageUrl: null });
    expect(view([due(2), due(2)], true).todo).toBeNull();
  });
});

describe("o que fazer", () => {
  it("junta o mesmo item de pedidos diferentes, com hoje e atrasado juntos", () => {
    const t = view([due(1, { items: [line("Bolo de cenoura")] }), due(2, { items: [line("Bolo de cenoura"), line("Brigadeiro", 50)] })]).todo;
    expect(t).toEqual({ title: "Para fazer hoje", lines: [{ qty: 50, text: "Brigadeiro" }, { qty: 2, text: "Bolo de cenoura" }], more: 0 });
  });
  it("sabor, medida e observação diferentes nunca se somam", () => {
    const items = [
      line("Bolo", 1, { options: [{ id: "a", name: "Cenoura" }] }), line("Bolo", 1, { options: [{ id: "b", name: "Milho" }] }), line("Bolo", 1, { options: [{ id: "a", name: "Cenoura" }] }),
      line("Torta", 1, { measure: { unit: "kg", amount: 1000 } }), line("Torta", 1, { measure: { unit: "kg", amount: 2000 } }), line("Brigadeiro", 50), line("Brigadeiro", 50, { note: "sem granulado" }),
    ];
    const t = todoOf(items.map((i) => ({ items: [i] })) as never, 9)!;
    expect(t.lines.map((l) => `${l.qty}× ${l.text}`)).toEqual(["50× Brigadeiro", "50× Brigadeiro (ver observação)", "2× Bolo (Cenoura)", "1× Bolo (Milho)", "1× Torta (1 kg)", "1× Torta (2 kg)"]);
  });
  it("nada para juntar: a lista não aparece, porque só repetiria os pedidos", () => {
    expect(view([due(2), due(2, { items: [line("Torta")] })]).todo).toBeNull();
    expect(view([due(2, { items: [line("Bolo", 3)] })]).todo).toBeNull();
  });
  it("sem nada para hoje, mostra o de amanhã; o pronto não entra", () => {
    expect(view([due(2, { status: "READY" }), due(3), due(3)]).todo).toMatchObject({ title: "Para fazer amanhã", lines: [{ qty: 2, text: "Bolo de cenoura" }] });
    expect(view([due(4), due(4)]).todo).toBeNull();
  });
  it("muita coisa: as maiores, e quantas faltam", () => {
    const items = ["A", "B", "C", "D", "E", "F"].map((x) => line(x));
    expect(view([due(2, { items }), due(2, { items })]).todo).toMatchObject({ more: 2 });
  });
});
