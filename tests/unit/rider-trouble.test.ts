/** Problema no caminho, folga e agenda do celular: as frases e as contas, sem banco. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RidersNow, ridersNow } from "@/components/painel/courier/riders-now";
import { awayLimits, isAway, listedNow } from "@/lib/courier/away-text";
import { workCalendarLink } from "@/lib/courier/day-calendar";
import { TROUBLE_KEYS, troubleLine, troubleOf } from "@/lib/courier/trouble-text";
import { bannedIn } from "@/lib/courier/rules";
import { newTroubles, TroubleNote } from "@/components/painel/courier/trouble-note";
import type { BoardOrder } from "@/lib/orders";

const now = new Date("2027-01-09T15:00:00Z");

describe("problema", () => {
  it("vale por 6 horas; código desconhecido não vira aviso", () => {
    const at = new Date("2027-01-09T10:00:00Z");
    expect(troubleOf({ kind: "TIRE", note: null, at }, now)).toBe("o pneu furou");
    expect(troubleOf({ kind: "TIRE", note: null, at: new Date("2027-01-09T08:59:00Z") }, now)).toBeNull();
    expect(troubleOf({ kind: "X", note: null, at }, now)).toBeNull();
    expect(troubleOf({ kind: "OTHER", note: "a rua está fechada", at }, now)).toBe("a rua está fechada");
    expect(troubleOf(null, now)).toBeNull();
  });
  it("a frase da loja diz quem e o quê, sem palavra proibida", () => {
    for (const kind of TROUBLE_KEYS) expect(bannedIn(troubleLine("João", troubleOf({ kind, note: "x y z", at: now }, now)!))).toEqual([]);
    expect(troubleLine("João", "o pneu furou")).toBe("João avisou de um problema: o pneu furou");
  });
  const o = (more: object = {}) => ({ id: "1", number: 1, mode: "DELIVERY", status: "READY", courierId: "j", courier: { name: "João", trouble: "o pneu furou" }, offer: null, fail: null, track: null, handoff: null, ...more }) as unknown as BoardOrder;
  it("no quadro, quem avisou aparece em destaque com o motivo", () => {
    expect(ridersNow([{ id: "j", name: "João" }], [o()])[0]).toMatchObject({ tone: "alert", text: "Avisou de um problema: o pneu furou" });
  });
  it("a linha fechada do quadro já conta, seja qual for a aba aberta", () => {
    const html = renderToStaticMarkup(h(RidersNow, { couriers: [{ id: "j", name: "João" }], orders: [o()], onOpen: () => undefined }));
    expect(html.slice(0, html.indexOf("</summary>"))).toContain("João avisou de um problema: o pneu furou");
  });
  it("o recado toca uma vez por pessoa, e de novo se o motivo mudar", () => {
    const rung = new Set<string>();
    expect(newTroubles([o(), o({ id: "2" })], rung)).toEqual(["João avisou de um problema: o pneu furou"]);
    expect(newTroubles([o()], rung)).toEqual([]);
    expect(newTroubles([o({ courier: { name: "João", trouble: "a moto quebrou" } })], rung)).toHaveLength(1);
    expect(newTroubles([o({ courier: { name: "João" } })], rung)).toEqual([]);
    expect(newTroubles([o()], rung)).toHaveLength(1);
  });
  it("no pedido, aparece só enquanto está aberto e com acesso", () => {
    const html = (x: BoardOrder) => renderToStaticMarkup(h(TroubleNote, { o: x }));
    expect(html(o())).toContain("João avisou de um problema: o pneu furou");
    expect(html(o({ status: "COMPLETED" }))).toBe("");
    expect(html(o({ courier: { name: "João" } }))).toBe("");
  });
});

describe("folga", () => {
  it("fora até a data; no dia da volta aparece sozinho", () => {
    const until = new Date("2027-01-12T03:00:00Z");
    expect(isAway(until, now)).toBe(true);
    expect(isAway(until, until)).toBe(false);
    expect(isAway(null, now)).toBe(false);
    expect(listedNow({ available: true, awayUntil: until }, now)).toBe(false);
    expect(listedNow({ available: true, awayUntil: until }, until)).toBe(true);
    expect(listedNow({ available: false, awayUntil: null }, now)).toBe(false);
  });
  it("escolhe de amanhã até 90 dias, no relógio da cidade", () => {
    expect(awayLimits(new Date("2027-01-10T01:00:00Z"), "America/Sao_Paulo")).toEqual({ min: "2027-01-10", max: "2027-04-09" });
  });
});

it("agenda do celular: loja, horário e endereço, e mais nada", () => {
  const url = new URL(workCalendarLink({ storeName: "Pizzaria X", start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z", address: "Rua A, 1" }));
  expect(url.host).toBe("calendar.google.com");
  expect(Object.fromEntries(url.searchParams)).toEqual({ action: "TEMPLATE", text: "Entregas: Pizzaria X", dates: "20270109T210000Z/20270110T020000Z", location: "Rua A, 1" });
});
