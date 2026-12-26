import { describe, expect, it } from "vitest";
import {
  MAX_REORDERS,
  itemsSummary,
  liveOrders,
  orderStepIndex,
  orderStepLabels,
  pickReorders,
  personalOrEmpty,
  recentDeviceOrders,
  scheduledAhead,
} from "@/lib/home-personal-rules";

const now = new Date("2026-12-18T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

describe("liveOrders", () => {
  const o = (id: string, extra: Partial<{ channel: string; status: string; createdAt: Date }> = {}) => ({
    id,
    channel: "APP",
    status: "NEW",
    createdAt: hoursAgo(1),
    ...extra,
  });
  it("pedido pelo app, aberto, de 1 h: entra", () => expect(liveOrders([o("a")], now).map((x) => x.id)).toEqual(["a"]));
  it("pedido só pelo WhatsApp não vira 'em andamento'", () => expect(liveOrders([o("a", { channel: "WHATSAPP" })], now)).toEqual([]));
  it("aceito há 25 h (encomenda, esquecido) não ocupa o topo", () =>
    expect(liveOrders([o("a", { status: "ACCEPTED", createdAt: hoursAgo(25) })], now)).toEqual([]));
  it("concluído fica fora", () => expect(liveOrders([o("a", { status: "COMPLETED" })], now)).toEqual([]));
  it("no máximo 2, os mais recentes", () =>
    expect(liveOrders([o("a"), o("b", { status: "READY" }), o("c", { status: "ACCEPTED" })], now).map((x) => x.id)).toEqual(["a", "b"]));
});

describe("pickReorders", () => {
  const o = (id: string, storeId: string, extra: Partial<{ status: string; items: unknown[] }> = {}) => ({
    id,
    storeId,
    status: "COMPLETED",
    items: [{ qty: 1, name: "X" }],
    ...extra,
  });
  const all = new Set(Array.from({ length: 12 }, (_, i) => `s${i}`));
  it("uma por loja, a mais recente", () => expect(pickReorders([o("1", "s1"), o("2", "s1")], all).map((x) => x.id)).toEqual(["1"]));
  it("cancelado fica fora e o anterior da mesma loja entra", () =>
    expect(pickReorders([o("1", "s1", { status: "CANCELLED" }), o("2", "s1")], all).map((x) => x.id)).toEqual(["2"]));
  it("pedido sem itens fica fora", () => expect(pickReorders([o("1", "s1", { items: [] })], all)).toEqual([]));
  it("loja fora da vitrine fica fora", () => expect(pickReorders([o("1", "zz")], all)).toEqual([]));
  it(`no máximo ${MAX_REORDERS} lojas`, () =>
    expect(pickReorders(Array.from({ length: 10 }, (_, i) => o(String(i), `s${i}`)), all)).toHaveLength(MAX_REORDERS));
  it("pedido pelo WhatsApp (status NEW para sempre) também pode ser repetido", () =>
    expect(pickReorders([o("1", "s1", { status: "NEW" })], all)).toHaveLength(1));
});

describe("recentDeviceOrders", () => {
  const t = now.getTime();
  const d = (id: string, h: number) => ({ id, createdAt: t - h * 3_600_000 });
  it("23 h entra, 25 h fica fora", () => expect(recentDeviceOrders([d("a", 23), d("b", 25)], t).map((x) => x.id)).toEqual(["a"]));
  it("pedido feito com login não aparece para quem está sem login no mesmo aparelho", () =>
    expect(recentDeviceOrders([{ ...d("a", 1), account: "A" }, d("b", 1)], t).map((x) => x.id)).toEqual(["b"]));
  it("no máximo 5 consultas", () => expect(recentDeviceOrders(Array.from({ length: 8 }, (_, i) => d(String(i), 1)), t)).toHaveLength(5));
});

describe("etapas e itens", () => {
  it("etapa de cada status", () => {
    expect(orderStepIndex("NEW")).toBe(0);
    expect(orderStepIndex("ACCEPTED")).toBe(1);
    expect(orderStepIndex("READY")).toBe(2);
  });
  it("rótulos por entrega ou retirada", () => {
    expect(orderStepLabels("DELIVERY")).toEqual(["Enviado", "Em preparo", "A caminho", "Entregue"]);
    expect(orderStepLabels("PICKUP")[2]).toBe("Pronto");
    expect(orderStepLabels(null)[3]).toBe("Retirado");
  });
  it("loja de serviço: sem preparo, entrega nem retirada, como na tela do pedido", () => {
    expect(orderStepLabels("DELIVERY", true)).toEqual(["Enviado", "Confirmado", "A caminho", "Concluído"]);
    expect(orderStepLabels("PICKUP", true)).toEqual(["Enviado", "Confirmado", "Pronto", "Concluído"]);
  });
  it("encomenda ou agendado antes da hora: a loja confirmou e ainda não está preparando", () => {
    expect(orderStepLabels("PICKUP", false, true)).toEqual(["Enviado", "Confirmado", "Pronto", "Retirado"]);
    expect(orderStepLabels("DELIVERY", false, true)[1]).toBe("Confirmado");
    expect(orderStepLabels("DELIVERY", true, true)).toEqual(orderStepLabels("DELIVERY", true));
  });
  it("resumo dos itens", () =>
    expect(itemsSummary([{ qty: 2, name: "X-Burguer" }, { qty: 1, name: "Coca" }])).toBe("2× X-Burguer, 1× Coca"));
});

describe("hora marcada feita dias antes", () => {
  it("continua entre os pedidos em andamento até o dia", () => {
    const now = new Date("2026-12-26T15:00:00Z");
    const o = { id: "a", channel: "APP", status: "ACCEPTED", createdAt: new Date("2026-12-23T12:00:00Z"), preferredSlot: "2026-12-28|10:00", slotMinutes: 60 };
    expect(liveOrders([o], now)).toEqual([o]);
  });
});

describe("scheduledAhead", () => {
  const sp = { preferredSlot: "2026-12-26|18:30", tz: "America/Sao_Paulo" as const }; // 21:30Z
  const ms = { preferredSlot: "2026-12-26|18:30", tz: "America/Campo_Grande" as const }; // 22:30Z
  const at = (hm: string) => new Date(`2026-12-26T${hm}:00Z`);
  it("espera até 45 min antes da hora combinada, como na tela do pedido", () => {
    expect(scheduledAhead(sp, at("20:44"))).toBe(true);
    expect(scheduledAhead(sp, at("20:45"))).toBe(false);
    expect(scheduledAhead(sp, at("23:00"))).toBe(false);
  });
  it("a hora é no relógio da cidade da loja", () => {
    expect(scheduledAhead(ms, at("21:44"))).toBe(true);
    expect(scheduledAhead(ms, at("21:45"))).toBe(false);
  });
  it("pedido para agora, só com período ou hora marcada de serviço não é agendado", () => {
    expect(scheduledAhead({ preferredSlot: null }, at("10:00"))).toBe(false);
    expect(scheduledAhead({ preferredSlot: "2026-12-26|TARDE" }, at("10:00"))).toBe(false);
    expect(scheduledAhead({ ...sp, slotMinutes: 60 }, at("10:00"))).toBe(false);
  });
});

describe("personalOrEmpty", () => {
  it("falha na consulta pessoal não derruba o início: blocos vazios", async () =>
    expect(await personalOrEmpty(Promise.reject(new Error("db fora")))).toEqual({ live: [], reorders: [] }));
  it("com sucesso, devolve o resultado", async () => {
    const r = { live: [1], reorders: [2] };
    expect(await personalOrEmpty(Promise.resolve(r))).toBe(r);
  });
});
