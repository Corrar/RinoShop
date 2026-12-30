/** As regras da Agenda do painel: fechar e abrir o dia, o tamanho do bloqueio e a situação de cada atendimento. */
import { describe, expect, it } from "vitest";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { blockText, blocksToOpen, conflictText, dayClosed, itemState, itemsOf, needsRemind, type AgendaBlock, type BoardDay } from "@/lib/agenda-board";

const FRI = "2027-03-12";
const ANA = { id: "ana", name: "Ana", days: [1, 2, 3, 4, 5] };
const BIA = { id: "bia", name: "Bia", days: [5, 6] };
let n = 0;
const block = (over: Partial<AgendaBlock> = {}): AgendaBlock => ({ id: `b${++n}`, day: FRI, endDay: FRI, start: 0, end: 1440, proId: null, note: "", ...over });
const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({
  kind: "order", id: `i${++n}`, orderId: "p", enrollmentId: null, clientId: null, number: 1, day: FRI, time: "09:00", minutes: 60, name: "Maria Silva", phone: "18990000000",
  services: "Manicure", proId: null, proName: null, status: "ACCEPTED", reminded: false, canNotify: false, remindText: "Oi", ...over,
});
const day = (over: Partial<BoardDay> = {}): BoardDay => ({ day: FRI, open: [[540, 720]], step: 30, pros: [], items: [], blocks: [], ...over });

describe("liberar", () => {
  it("diz o que será liberado", () => {
    expect(blockText(block({ start: 720, end: 840, note: "Almoço" }), [])).toBe("Almoço, 12/03, das 12:00 às 14:00");
    expect(blockText(block({ endDay: "2027-03-20", note: "Férias" }), [ANA, BIA])).toBe("Férias, de 12/03 a 20/03, dia inteiro, todas as pessoas");
    expect(blockText(block({ proId: "ana" }), [ANA, BIA])).toBe("Bloqueio, 12/03, dia inteiro, Ana");
  });
});

describe("fechar e abrir o dia", () => {
  it("fechado quando ninguém sobra", () => {
    expect(dayClosed(day(), null)).toBe(false);
    expect(dayClosed(day({ blocks: [block()] }), null)).toBe(true);
    const d = day({ pros: [ANA, BIA], blocks: [block({ proId: "ana" })] });
    expect(dayClosed(d, null)).toBe(false);
    expect(dayClosed(d, "ana")).toBe(true);
    expect(dayClosed(day({ blocks: [block({ start: 540, end: 630 }), block({ start: 630, end: 720 })] }), null)).toBe(true);
  });
  it("abrir tira o que fecha o dia e deixa o resto", () => {
    const lunch = block({ start: 600, end: 660 });
    const all = block();
    const ana = block({ proId: "ana", endDay: "2027-03-20" });
    expect(blocksToOpen(day({ blocks: [lunch, all] }), null)).toEqual([all]);
    // a folga de Ana é dela: abrir a loja não mexe nela
    expect(blocksToOpen(day({ pros: [ANA, BIA], blocks: [all, ana] }), null)).toEqual([all]);
    expect(blocksToOpen(day({ pros: [ANA, BIA], blocks: [all, ana] }), "ana")).toEqual([all, ana]);
    expect(blocksToOpen(day({ pros: [ANA, BIA], blocks: [ana] }), "ana")).toEqual([ana]);
  });
});

describe("atendimentos", () => {
  const at = (hhmm: string) => new Date(`${FRI}T${hhmm}:00-03:00`);
  it("filtro por profissional mantém os sem profissional", () => {
    const list = [item({ proId: "ana" }), item({ proId: "bia" }), item()];
    expect(itemsOf(list, "ana")).toEqual([list[0], list[2]]);
    expect(itemsOf(list, null)).toHaveLength(3);
  });
  it("situação em uma palavra", () => {
    expect(itemState(item({ status: "NEW" }), at("08:00"))).toEqual({ text: "Esperando você", tone: "wait" });
    expect(itemState(item(), at("08:00"))).toEqual({ text: "Confirmado", tone: "ok" });
    expect(itemState(item(), at("09:30"))).toEqual({ text: "Agora", tone: "now" });
    expect(itemState(item(), at("10:00"))).toEqual({ text: "Falta concluir", tone: "wait" });
    expect(itemState(item({ status: "COMPLETED" }), at("09:30"))).toEqual({ text: "Concluído", tone: "done" });
    expect(itemState(item({ kind: "trial", status: "CONFIRMED" }), at("08:00")).text).toBe("Confirmado");
    expect(itemState(item({ kind: "lesson", status: "MISSED" }), at("12:00"))).toEqual({ text: "Faltou", tone: "done" });
  });
  it("lembrar pelo WhatsApp: só confirmado, sem aviso automático, com telefone e que ainda não começou", () => {
    expect(needsRemind(item(), at("08:00"))).toBe(true);
    expect(needsRemind(item({ canNotify: true }), at("08:00"))).toBe(false);
    expect(needsRemind(item({ status: "NEW" }), at("08:00"))).toBe(false);
    expect(needsRemind(item({ reminded: true }), at("08:00"))).toBe(false);
    expect(needsRemind(item({ phone: "" }), at("08:00"))).toBe(false);
    expect(needsRemind(item(), at("09:10"))).toBe(false);
    expect(needsRemind(item({ kind: "lesson", status: "BOOKED" }), at("08:00"))).toBe(true);
  });
  it("mensagem para quem estava marcado em cima do bloqueio", () => {
    expect(conflictText(item(), "Studio Exemplo", at("08:00"))).toBe("Oi, Maria! Aqui é Studio Exemplo. Sobre o seu horário hoje, às 09:00: não vou conseguir atender nessa hora. Podemos marcar outra?");
  });
});
