/** Um leitor de GPS só para a página: o mapa e o envio ao cliente dividem a mesma leitura. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGps } from "@/components/motoboy-app/gps";

const NOW = Date.UTC(2027, 0, 5);
type P = { timestamp?: number; coords: Record<string, number | null> };
const at = (latitude: number, more: Partial<P["coords"]> = {}): P => ({ timestamp: Date.now(), coords: { latitude, longitude: -50, accuracy: 8, heading: 90, speed: 7, ...more } });
function phone(state = "granted") {
  const g = { ok: (() => {}) as (p: P) => void, fail: (() => {}) as (e: { code: number }) => void, now: (() => {}) as (p: P) => void };
  let id = 0;
  const geo = {
    watchPosition: vi.fn((ok: (p: P) => void, fail: (e: { code: number }) => void) => ((g.ok = ok), (g.fail = fail), ++id)),
    getCurrentPosition: vi.fn((ok: (p: P) => void) => void (g.now = ok)),
    clearWatch: vi.fn(),
  };
  vi.stubGlobal("navigator", { geolocation: geo, permissions: { query: async () => ({ state }) } });
  return { g, geo, gps: createGps() };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createGps", () => {
  it("dois interessados, um observador só, e os dois recebem rumo, velocidade, precisão e hora", () => {
    const { g, geo, gps } = phone();
    const [map, send] = [vi.fn(), vi.fn()];
    gps.watch(map, vi.fn());
    gps.watch(send, vi.fn());
    g.ok(at(1));
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
    expect(geo.watchPosition.mock.calls[0]).toMatchObject([expect.any(Function), expect.any(Function), { enableHighAccuracy: true, maximumAge: 1_000 }]);
    for (const f of [map, send]) expect(f).toHaveBeenCalledExactlyOnceWith({ lat: 1, lng: -50, accuracy: 8, heading: 90, speed: 7, at: NOW });
  });
  it("um saiu: o outro continua; saíram os dois: solta o GPS", () => {
    const { g, geo, gps } = phone();
    const [map, send] = [vi.fn(), vi.fn()];
    const [a, b] = [gps.watch(map, vi.fn()), gps.watch(send, vi.fn())];
    gps.unwatch(a);
    expect(geo.clearWatch).not.toHaveBeenCalled();
    g.ok(at(1));
    expect([map.mock.calls.length, send.mock.calls.length]).toEqual([0, 1]);
    gps.unwatch(b);
    expect(geo.clearWatch).toHaveBeenCalledTimes(1);
  });
  it("quem entra depois recebe a última leitura, se ela for de agora", async () => {
    const { g, gps } = phone();
    gps.watch(vi.fn(), vi.fn());
    g.ok(at(1));
    await vi.advanceTimersByTimeAsync(5_000);
    const send = vi.fn();
    gps.watch(send, vi.fn());
    await settle();
    expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ lat: 1, at: NOW }));
  });
  it("leitura velha não vale: pede uma nova, sem aceitar a guardada, e não mexe no observador", async () => {
    const { g, geo, gps } = phone();
    gps.watch(vi.fn(), vi.fn());
    g.ok(at(1));
    await vi.advanceTimersByTimeAsync(20_000);
    geo.getCurrentPosition.mockClear();
    const send = vi.fn();
    gps.watch(send, vi.fn());
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(geo.getCurrentPosition.mock.calls[0]).toMatchObject([expect.any(Function), expect.any(Function), { maximumAge: 0 }]);
    g.now(at(2));
    expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ lat: 2 }));
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
  });
  it("pedido de leitura: vale para todos, com a hora dela, um por vez e só com a permissão dada", async () => {
    const { g, geo, gps } = phone();
    const [map, send] = [vi.fn(), vi.fn()];
    gps.watch(map, vi.fn());
    gps.watch(send, vi.fn());
    g.ok(at(1));
    await settle();
    geo.getCurrentPosition.mockClear();
    [map, send].forEach((f) => f.mockClear());
    gps.fresh();
    gps.fresh();
    await settle();
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1);
    const p = at(1);
    await vi.advanceTimersByTimeAsync(2_000);
    g.now(p);
    for (const f of [map, send]) expect(f).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ lat: 1, at: NOW }));
    const shy = phone("prompt");
    shy.gps.watch(vi.fn(), vi.fn());
    shy.gps.fresh();
    await settle();
    expect(shy.geo.getCurrentPosition).not.toHaveBeenCalled();
  });
  it("relógio do celular adiantado em um minuto: a leitura pedida agora é de agora, e as próximas se acertam por ela", async () => {
    const { g, gps } = phone();
    const ok = vi.fn();
    const id = gps.watch(ok, vi.fn());
    const late = (lat: number, ms = 0): P => ({ ...at(lat), timestamp: Date.now() - 60_000 - ms });
    g.ok(late(1));
    expect(ok).toHaveBeenLastCalledWith(expect.objectContaining({ at: NOW - 60_000 }));
    await settle();
    gps.fresh();
    await settle();
    g.now(late(2));
    expect(ok).toHaveBeenLastCalledWith(expect.objectContaining({ lat: 2, at: NOW }));
    g.ok(late(3, 700));
    expect(ok).toHaveBeenLastCalledWith(expect.objectContaining({ lat: 3, at: NOW - 700 }));
    gps.unwatch(id);
  });
  it("leitura de dois minutos atrás continua com a hora dela", () => {
    const { g, gps } = phone();
    const ok = vi.fn();
    gps.watch(ok, vi.fn());
    g.ok({ ...at(1), timestamp: NOW - 120_000 });
    expect(ok).toHaveBeenCalledWith(expect.objectContaining({ at: NOW - 120_000 }));
  });
  it("voltou de outro app: a leitura de antes de sair foi esquecida", async () => {
    const { g, geo, gps } = phone();
    const id = gps.watch(vi.fn(), vi.fn());
    g.ok(at(1));
    gps.unwatch(id);
    const send = vi.fn();
    gps.watch(send, vi.fn());
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(geo.watchPosition).toHaveBeenCalledTimes(2);
  });
  it("permissão negada: avisa os dois e solta; falta de sinal só avisa", () => {
    const { g, geo, gps } = phone();
    const [a, b] = [vi.fn(), vi.fn()];
    gps.watch(vi.fn(), a);
    gps.watch(vi.fn(), b);
    g.fail({ code: 2 });
    expect(geo.clearWatch).not.toHaveBeenCalled();
    g.fail({ code: 1 });
    expect([a.mock.calls, b.mock.calls]).toEqual([[[2], [1]], [[2], [1]]]);
    expect(geo.clearWatch).toHaveBeenCalledTimes(1);
  });
  it("rumo e velocidade que o aparelho não informa viram null; hora sem sentido vira a de agora", () => {
    const { g, gps } = phone();
    const ok = vi.fn();
    gps.watch(ok, vi.fn());
    g.ok({ timestamp: 5, coords: { latitude: 1, longitude: 2, accuracy: 9, heading: NaN } } as P);
    expect(ok).toHaveBeenCalledWith({ lat: 1, lng: 2, accuracy: 9, heading: null, speed: null, at: NOW });
  });
  it("já leu nesta página: a permissão está dada, mesmo que o navegador diga que vai perguntar", async () => {
    const { g, gps } = phone("prompt");
    expect(await gps.permission()).toBe("prompt");
    gps.watch(vi.fn(), vi.fn());
    g.ok(at(1));
    expect(await gps.permission()).toBe("granted");
  });
});
