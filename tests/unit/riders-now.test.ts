/** Quem está entregando: a situação de cada pessoa vem só dos pedidos do quadro e da pausa. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RidersNow, ridersNow, ridersSummary } from "@/components/painel/courier/riders-now";
import type { BoardOrder } from "@/lib/orders";

const order = (id: string, more: object = {}) =>
  ({ id, number: Number(id), mode: "DELIVERY", status: "READY", courierId: "j", courier: { name: "João" }, offer: null, fail: null, track: null, handoff: null, ...more }) as unknown as BoardOrder;
const joao = { id: "j", name: "João" }, caio = { id: "c", name: "Caio" };
const one = (...orders: BoardOrder[]) => ridersNow([joao], orders)[0];

describe("ridersNow", () => {
  it("sem pedido: sem entrega agora; em pausa: a pausa", () => {
    expect(one()).toMatchObject({ text: "Sem entrega agora", tone: "free", orders: [] });
    expect(ridersNow([{ ...joao, pause: "em pausa até 14:30" }], [])[0]).toMatchObject({ text: "Em pausa até 14:30", tone: "pause" });
  });
  it("na rua, para buscar e esperando aceitar", () => {
    expect(one(order("1"), order("2"))).toMatchObject({ text: "2 na rua", tone: "road" });
    expect(one(order("1"), order("2", { status: "ACCEPTED" })).text).toBe("1 na rua, 1 para buscar");
    expect(one(order("1", { status: "ACCEPTED", offer: { waiting: true, refusedBy: null } }))).toMatchObject({ text: "1 esperando aceitar", tone: "wait" });
  });
  it("chegou na loja, chegando no cliente e não conseguiu", () => {
    expect(one(order("1", { status: "ACCEPTED", offer: { waiting: false, refusedBy: null, arrived: true } })).text).toBe("Na loja, 1 para buscar");
    expect(one(order("1", { track: { arrivingAt: "2027-01-01T00:00:00Z", spot: null } }))).toMatchObject({ text: "1 na rua, chegando no cliente" });
    expect(one(order("1", { fail: { reason: "NO_ANSWER", note: null, state: "WAITING", tries: 1 } }))).toMatchObject({ text: "Não conseguiu entregar: responda no pedido", tone: "alert" });
  });
  it("pedido novo, concluído, retirada ou de outra pessoa não conta", () => {
    expect(one(order("1", { status: "NEW" }), order("2", { status: "DONE" }), order("3", { mode: "PICKUP" }), order("4", { courierId: "c" })).orders).toEqual([]);
  });
});

describe("resumo", () => {
  it("conta pessoas e pedidos de entrega sem ninguém", () => {
    const orders = [order("1"), order("2", { courierId: null, courier: null, status: "ACCEPTED" }), order("3", { courierId: null, courier: null, mode: "PICKUP" })];
    expect(ridersSummary(ridersNow([joao, caio], orders), orders)).toBe("1 com entrega · 1 sem entrega · 1 pedido sem entregador");
  });
  it("loja sem entregador não mostra nada; com um, mostra o nome e o número do pedido", () => {
    expect(renderToStaticMarkup(h(RidersNow, { couriers: [], orders: [], onOpen: () => {} }))).toBe("");
    const html = renderToStaticMarkup(h(RidersNow, { couriers: [joao], orders: [order("12")], onOpen: () => {} }));
    expect(html).toContain("João");
    expect(html).toMatch(/<button[^>]*aria-label="Abrir pedido #?0*12/);
  });
});
