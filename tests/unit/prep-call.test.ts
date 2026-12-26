import { afterEach, describe, expect, it, vi } from "vitest";
import { calledStore, dueToCall } from "@/components/painel/prep-call";

const at = (hm: string) => Date.parse(`2026-12-26T${hm}:00-03:00`);
/** pedido agendado para as 18:00, aceito de manhã (a loja é chamada às 17:15) */
const order = (id: string, over: object = {}) => ({
  id,
  status: "ACCEPTED",
  preferredSlot: "2026-12-26|18:00",
  slotMinutes: null,
  tz: "America/Sao_Paulo" as const,
  acceptedAt: new Date(at("09:00")).toISOString(),
  ...over,
});
const ids = (list: { id: string }[]) => list.map((o) => o.id);

describe("chamada para preparar o pedido agendado", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("toca uma vez por pedido: com a lista guardada, voltar ao quadro não toca de novo", () => {
    const orders = [order("p1"), order("p2", { preferredSlot: "2026-12-26|20:00" })];
    expect(dueToCall(orders, [], at("17:14")).ring).toEqual([]);
    const first = dueToCall(orders, [], at("17:15"));
    expect(ids(first.ring)).toEqual(["p1"]);
    expect(dueToCall(orders, first.called, at("17:30")).ring).toEqual([]);
    // o outro toca na hora dele
    expect(ids(dueToCall(orders, first.called, at("19:15")).ring)).toEqual(["p2"]);
  });

  it("só pedido agendado e já aceito", () => {
    const orders = [order("novo", { status: "NEW", acceptedAt: null }), order("pronto", { status: "READY" }), order("comum", { preferredSlot: null }), order("visita", { slotMinutes: 60 })];
    expect(dueToCall(orders, [], at("17:50"))).toEqual({ ring: [], called: [] });
  });

  it("aceito em cima da hora: a loja acabou de ver, então só anota", () => {
    const orders = [order("p1", { acceptedAt: new Date(at("17:29")).toISOString() })];
    const r = dueToCall(orders, [], at("17:30"));
    expect(r).toEqual({ ring: [], called: ["p1"] });
    expect(dueToCall(orders, r.called, at("17:40")).ring).toEqual([]);
  });

  it("pedido esquecido, que passou da hora há mais de 6 horas, não chama mais", () => {
    const orders = [order("p1")];
    expect(ids(dueToCall(orders, [], at("23:59")).ring)).toEqual(["p1"]);
    expect(dueToCall(orders, [], Date.parse("2026-12-27T00:01:00-03:00"))).toEqual({ ring: [], called: [] });
    expect(dueToCall(orders, [], Date.parse("2026-12-29T12:00:00-03:00")).ring).toEqual([]);
  });

  it("guarda só os últimos 200", () => {
    const old = Array.from({ length: 200 }, (_, i) => `v${i}`);
    const { called } = dueToCall([order("p1")], old, at("17:15"));
    expect(called).toHaveLength(200);
    expect(called.at(-1)).toBe("p1");
  });

  it("recarregar a página não esquece, e cada loja tem a sua lista", async () => {
    const disk = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) } });
    calledStore("loja-a").set(["p1"]);
    vi.resetModules();
    const again = await import("@/components/painel/prep-call");
    expect(again.calledStore("loja-a").get()).toEqual(["p1"]);
    expect(again.calledStore("loja-b").get()).toEqual([]);
  });
});
