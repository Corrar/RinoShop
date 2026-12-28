/** Onde está a entrega: frases com a hora da loja, contas dos blocos do mapa e o que a tela mostra. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepView } from "@/components/site/map-pins";
import { mapTiles, project, viewOf } from "@/components/site/map-tiles";
import { arrivingText, mapLink, OrderTrack, retryIn, routeAsker, spotAge, spotLine, spotTime } from "@/components/site/order-track";
import type { OrderTrackView } from "@/lib/track-text";

const SP = "America/Sao_Paulo";
const at = "2027-01-08T23:12:00.000Z";
const later = (min: number) => Date.parse(at) + min * 60_000;
const spot = { lat: -21.7253, lng: -50.7225, at };
const html = (track: OrderTrackView) => renderToStaticMarkup(createElement(OrderTrack, { track, tz: SP, feed: "/x" }));
const plain = (s: string) => s.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("frases", () => {
  it("a hora é a do relógio da cidade da loja", () => {
    expect(arrivingText("2027-01-08T23:14:00.000Z", SP)).toBe("Quem entrega avisou às 20:14 que está chegando");
    expect(arrivingText("2027-01-08T23:14:00.000Z", "America/Campo_Grande")).toContain("às 19:14");
    expect(spotTime(at, SP)).toBe("Posição das 20:12");
    expect(spotTime(at, "America/Campo_Grande")).toBe("Posição das 19:12");
  });

  it("à 1 da manhã a frase fica no singular, e a meia-noite é 00", () => {
    expect(arrivingText("2027-01-09T04:05:00.000Z", SP)).toContain("avisou à 01:05");
    expect(spotTime("2027-01-09T04:05:00.000Z", SP)).toBe("Posição da 01:05");
    expect(spotTime("2027-01-09T03:00:00.000Z", SP)).toBe("Posição das 00:00");
  });

  it("diz há quanto tempo; relógio do aparelho atrasado não vira tempo negativo", () => {
    expect(spotAge(at, later(0.5))).toBe("agora há pouco");
    expect(spotAge(at, later(-5))).toBe("agora há pouco");
    expect(spotAge(at, later(4.9))).toBe("há 4 min");
    expect(spotAge(at, later(70))).toBe("há 1 h 10 min");
  });

  it("menos de 40 s é ao vivo; mais velha diz a hora e há quanto tempo, e com 3 minutos avisa que pode ter mudado", () => {
    expect(spotLine(at, later(0.6), SP)).toEqual({ live: true, text: "Ao vivo", age: null, note: null });
    expect(spotLine(at, later(0.7), SP)).toEqual({ live: false, text: "Posição das 20:12", age: "agora há pouco", note: null });
    expect(spotLine(at, later(2), SP)).toEqual({ live: false, text: "Posição das 20:12", age: "há 2 min", note: null });
    expect(spotLine(at, later(3), SP)).toMatchObject({ live: false, age: "há 3 min", note: "Já pode ter mudado." });
    expect(spotLine(at, null, SP)).toEqual({ live: false, text: "Posição das 20:12", age: null, note: null });
  });
});

describe("contas do mapa", () => {
  const size = { w: 380, h: 180 };

  it("acha o bloco certo do OpenStreetMap", () => {
    expect(project(0, 0, 0)).toEqual({ x: 128, y: 128 });
    // conta de referência do wiki do OSM: x = (lng+180)/360·2^z; y = (1 − asinh(tan lat)/π)/2·2^z
    const p = project(spot.lat, spot.lng, 15);
    const rad = (spot.lat * Math.PI) / 180;
    expect(p.x / 256).toBeCloseTo(((spot.lng + 180) / 360) * 2 ** 15, 6);
    expect(p.y / 256).toBeCloseTo(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 2 ** 15, 6);
  });

  it("os blocos cobrem a caixa toda, e são poucos", () => {
    const tiles = mapTiles(viewOf(spot, 15), size);
    expect(tiles.length).toBeLessThanOrEqual(6);
    expect(Math.min(...tiles.map((t) => t.x))).toBeLessThanOrEqual(0);
    expect(Math.min(...tiles.map((t) => t.y))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.x + 256))).toBeGreaterThanOrEqual(size.w);
    expect(Math.max(...tiles.map((t) => t.y + 256))).toBeGreaterThanOrEqual(size.h);
    for (const t of tiles) expect(t.src).toMatch(/^https:\/\/tile\.openstreetmap\.org\/15\/\d+\/\d+\.png$/);
    expect(mapTiles(viewOf(spot, 15), { w: 0, h: 0 })).toEqual([]);
  });

  it("a posição exata não vai no endereço dos blocos", () => {
    for (const t of mapTiles(viewOf(spot, 15), size)) expect(t.src).not.toContain("21.7");
  });

  it("sem trajeto, só a moto: andou pouco, o mapa fica no lugar; perto da borda, centraliza de novo", () => {
    const cover = { top: 0, bottom: 0 };
    const bike = (lng: number) => [{ id: "eu", kind: "me" as const, lat: spot.lat, lng }];
    const first = keepView(null, bike(spot.lng), size, cover);
    expect(first.z).toBe(15);
    expect(keepView(first, bike(spot.lng + 0.001), size, cover)).toBe(first);
    expect(keepView(first, bike(spot.lng + 0.02), size, cover).x).toBeGreaterThan(first.x);
  });

  it("o link abre o ponto no mapa", () => {
    expect(mapLink(spot)).toBe("https://www.google.com/maps/search/?api=1&query=-21.7253,-50.7225");
  });
});

describe("tela", () => {
  it("sem aviso e sem posição não ocupa espaço", () => {
    expect(html({ arrivingAt: null, spot: null })).toBe("");
  });

  it("só o aviso: sem mapa nem crédito", () => {
    const out = html({ arrivingAt: at, spot: null });
    expect(out).toContain("avisou às 20:12 que está chegando");
    expect(out).not.toMatch(/OpenStreetMap|Posição|role="img"/);
  });

  it("com posição: hora, texto do mapa, link e crédito", () => {
    const out = html({ arrivingAt: null, spot });
    expect(plain(out)).toContain("Posição das 20:12");
    expect(plain(out)).not.toMatch(/ao vivo/i);
    expect(plain(out)).toContain("© OpenStreetMap");
    // sem trajeto na tela, nada veio da Geoapify
    expect(out).not.toContain("Geoapify");
    expect(plain(out)).toContain("Abrir no mapa");
    expect(out).toMatch(/role="img" aria-label="Mapa com a posição de quem entrega às 20:12"/);
    expect(plain(out)).not.toContain("chegando");
  });

  it("no servidor não diz há quanto tempo (o relógio do aparelho é outro), nem pede blocos", () => {
    const out = html({ arrivingAt: null, spot });
    expect(plain(out)).not.toMatch(/há \d|agora há pouco/);
    expect(out).not.toContain("<img");
  });

  it("a posição não é lida a cada atualização", () => {
    expect(html({ arrivingAt: null, spot })).toContain('aria-live="off"');
  });
});

describe("trajeto do cliente", () => {
  it("quando pedir: já, depois de esperar, ou nunca mais", () => {
    expect(retryIn("wait")).toBe(20_000);
    expect(retryIn("error")).toBe(60_000);
    for (const why of ["off", "unfound", "limit"] as const) expect(retryIn(why)).toBeNull();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const route = { path: "x", meters: 10, to: { lat: 1, lng: 1 }, exact: true };
  function setup(answers: unknown[]) {
    vi.useFakeTimers();
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return { ok: true, json: async () => answers.shift() };
    });
    return urls;
  }

  it("pede uma vez, com o token; saiu do trajeto: espera os 20 s", async () => {
    const urls = setup([{ route }, { route }]);
    const got = vi.fn();
    const a = routeAsker({ orderId: "p1", token: "a b" }, got);
    a.ask();
    await vi.advanceTimersByTimeAsync(0);
    expect(urls).toEqual(["/api/pedido/p1/rota?t=a%20b"]);
    expect(got).toHaveBeenCalledWith(route);
    a.ask();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(urls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(urls).toHaveLength(2);
  });

  it("sem rota, avisa onde fica a casa, quando se sabe", async () => {
    const to = { lat: -21.73, lng: -50.71 };
    setup([{ route: null, why: "limit", to }, { route: null, why: "limit" }]);
    const home = vi.fn();
    for (let i = 0; i < 2; i++) {
      routeAsker({ orderId: "p1", token: null }, vi.fn(), home).ask();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(home.mock.calls).toEqual([[to]]);
  });

  it("internet que caiu tenta de novo em 20 s; erro do servidor, em 60 s; sem acesso, para", async () => {
    vi.useFakeTimers();
    const tries = async (reply: () => Promise<unknown>, ms: number) => {
      const urls: string[] = [];
      vi.stubGlobal("fetch", async (url: string) => (urls.push(url), reply()));
      const a = routeAsker({ orderId: "p1", token: null }, vi.fn());
      a.ask();
      await vi.advanceTimersByTimeAsync(ms);
      a.stop();
      return urls.length;
    };
    const down = async () => { throw new TypeError("sem internet"); };
    const status = (n: number) => async () => ({ ok: false, status: n, json: async () => ({}) });
    expect(await tries(down, 19_000)).toBe(1);
    expect(await tries(down, 21_000)).toBe(2);
    expect(await tries(status(502), 59_000)).toBe(1);
    expect(await tries(status(502), 61_000)).toBe(2);
    expect(await tries(status(404), 600_000)).toBe(1);
  });

  it("no limite para de pedir; tela fechada também", async () => {
    let urls = setup([{ route: null, why: "limit" }]);
    routeAsker({ orderId: "p1", token: null }, vi.fn()).ask();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(urls).toHaveLength(1);
    urls = setup([{ route: null, why: "wait" }]);
    const a = routeAsker({ orderId: "p1", token: null }, vi.fn());
    a.ask();
    await vi.advanceTimersByTimeAsync(0);
    a.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(urls).toHaveLength(1);
  });
});
