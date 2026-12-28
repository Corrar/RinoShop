/** Onde está a entrega, ao vivo: a busca leve da posição, qual ponto vale, o texto honesto e o bico da moto. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noseDeg } from "@/components/site/map-ride";
import { isLive, pickSpot, trackPoller, type LiveTrack } from "@/components/site/live-track";
import { lineOf } from "@/lib/route-text";

const T0 = Date.parse("2027-01-08T23:12:00.000Z");
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const spot = (s: number, lat = -21.7253) => ({ lat, lng: -50.7225, at: iso(s) });

describe("a busca da posição", () => {
  let shown = "visible";
  const heard = new Map<string, () => void>();
  const bus = { addEventListener: (n: string, f: () => void) => void heard.set(n, f), removeEventListener: (n: string) => void heard.delete(n) };
  let calls: number[] = [];
  let reply: () => Promise<unknown>;
  const good = async () => ({ ok: true, json: async () => ({ track: { arrivingAt: null, spot: spot(0) }, now: iso(4) }) });
  beforeEach(() => {
    vi.useFakeTimers({ now: T0 });
    shown = "visible";
    calls = [];
    reply = good;
    heard.clear();
    vi.stubGlobal("document", { get visibilityState() { return shown; }, ...bus });
    vi.stubGlobal("window", bus);
    vi.stubGlobal("fetch", (url: string) => {
      expect(url).toBe("/x");
      calls.push(Math.round((Date.now() - T0) / 1000));
      return reply();
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const wait = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

  it("na hora, e depois de 5 em 5 s; diz a hora do servidor", async () => {
    const got: LiveTrack[] = [];
    const stop = trackPoller("/x", (t) => got.push(t));
    await wait(11);
    expect(calls).toEqual([0, 5, 10]);
    expect(got[0]).toEqual({ spot: spot(0), at: iso(4), skew: 4_000 });
    stop();
    await wait(60);
    expect(calls).toHaveLength(3);
    expect(heard.size).toBe(0);
  });
  it("tela escondida para; de volta, busca na hora", async () => {
    trackPoller("/x", vi.fn());
    await wait(1);
    shown = "hidden";
    heard.get("visibilitychange")!();
    await wait(120);
    expect(calls).toEqual([0]);
    shown = "visible";
    heard.get("visibilitychange")!();
    await wait(6);
    expect(calls).toEqual([0, 121, 126]);
  });
  it("aberta já escondida, não busca nada", async () => {
    shown = "hidden";
    trackPoller("/x", vi.fn());
    await wait(60);
    expect(calls).toEqual([]);
  });
  it("sem internet, a espera cresce até 1 min; quando ela volta, busca na hora e no ritmo de antes", async () => {
    reply = async () => Promise.reject(new TypeError("rede"));
    trackPoller("/x", vi.fn());
    await wait(200);
    expect(calls).toEqual([0, 10, 30, 70, 130, 190]);
    reply = good;
    heard.get("online")!();
    await wait(6);
    expect(calls.slice(6)).toEqual([200, 205]);
  });
  it("erro do servidor também espera mais, e não apaga o que está na tela", async () => {
    reply = async () => ({ ok: false, status: 500 });
    const got = vi.fn();
    trackPoller("/x", got);
    await wait(31);
    expect(calls).toEqual([0, 10, 30]);
    expect(got).not.toHaveBeenCalled();
  });
  it("resposta que chega depois de fechar não conta", async () => {
    let free: (v: unknown) => void = () => {};
    reply = () => new Promise((r) => (free = r));
    const got = vi.fn();
    const stop = trackPoller("/x", got);
    await wait(2);
    stop();
    free(await good());
    await wait(30);
    expect(got).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });
});

describe("qual ponto vale", () => {
  const live = (s: ReturnType<typeof spot> | null, at: number): LiveTrack => ({ spot: s, at: iso(at), skew: 0 });
  it("o da busca, num ritmo só: o pedido só vale se estiver bem à frente", () => {
    expect(pickSpot(spot(0), null)).toEqual(spot(0));
    expect(pickSpot(spot(0), live(spot(5), 6))).toEqual(spot(5));
    expect(pickSpot(spot(10), live(spot(5), 6))).toEqual(spot(5));
    expect(pickSpot(spot(20), live(spot(5), 6))).toEqual(spot(20));
  });
  it("desligou: some na hora, e só volta com posição de depois", () => {
    expect(pickSpot(spot(0), live(null, 6))).toBeNull();
    expect(pickSpot(spot(10), live(null, 6))).toEqual(spot(10));
    expect(pickSpot(null, live(spot(5), 6))).toBeNull();
  });
});

describe("ao vivo ou não", () => {
  it("só com menos de 40 s (a moto parada manda de 15 em 15 s), pela hora do servidor", () => {
    expect(isLive(iso(0), T0 + 39_000)).toBe(true);
    expect(isLive(iso(0), T0 + 41_000)).toBe(false);
  });
});

describe("para onde o bico aponta", () => {
  const a = { lat: -21.73, lng: -50.72 };
  const north = { lat: -21.729, lng: -50.72 };
  const east = { lat: -21.729, lng: -50.719 };
  it("na linha, o rumo da rua; antes e depois da curva", () => {
    const line = lineOf([a, north, east]);
    expect(noseDeg(null, null, { p: a, at: 0 }, line)).toBeCloseTo(0, 0);
    expect(noseDeg(0, a, { p: north, at: line.at[1] + 20 }, line)).toBeCloseTo(90, 0);
  });
  it("fora da linha, entre as duas leituras; andou pouco, fica como estava", () => {
    expect(noseDeg(null, a, { p: north, at: null }, null)).toBeCloseTo(0, 0);
    expect(noseDeg(45, a, { p: { ...a, lat: a.lat + 0.00002 }, at: null }, null)).toBe(45);
    expect(noseDeg(null, null, { p: a, at: null }, null)).toBeNull();
  });
});
