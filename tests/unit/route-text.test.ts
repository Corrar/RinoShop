/** Trajeto pelas ruas: ler a linha do Google e saber quanto falta, onde a moto está e quando saiu do caminho. */
import { describe, expect, it } from "vitest";
import { decodePath, lineOf, nearest, OFF_ROUTE_M, pointAt, restOf, ride, startRide, type Line } from "@/lib/route-text";

// 1 metro, em graus
const M = 1 / 111_195;
const at = (north: number, east: number) => ({ lat: north * M, lng: east * M });
/** um L: 1000 m para o norte, 1000 m para o leste */
const L: Line = lineOf([at(0, 0), at(1000, 0), at(1000, 1000)]);

describe("ler a linha", () => {
  it("o exemplo da documentação do Google", () => {
    expect(decodePath("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
  });

  it("linha vazia, cortada ou com lixo não quebra a tela", () => {
    for (const s of ["", "_p~iF", "_p~iF~ps|U_ulL", "\u0001\u0002", "~~~~~~~~~~~~~~~~~~~~~~~~"]) {
      for (const p of decodePath(s)) expect(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180).toBe(true);
    }
    expect(decodePath("_p~iF~ps|U_ulL")).toHaveLength(1);
  });
});

describe("andar na linha", () => {
  it("mede o comprimento e acha o ponto a tantos metros", () => {
    expect(L.total).toBeCloseTo(2000, 0);
    expect(pointAt(L, 500).lat).toBeCloseTo(500 * M, 7);
    expect(pointAt(L, 1500).lng).toBeCloseTo(500 * M, 7);
    expect(pointAt(L, -5)).toEqual(L.points[0]);
    expect(pointAt(L, 99_999)).toEqual(L.points[2]);
  });

  it("o ponto mais perto, e a que distância da linha", () => {
    const n = nearest(L, at(400, 25));
    expect(n.at).toBeCloseTo(400, 0);
    expect(n.off).toBeCloseTo(25, 0);
  });

  it("rua de ida e volta: fica no trecho em que a moto vinha, não pula para a volta", () => {
    const back = lineOf([at(0, 0), at(1000, 0), at(1000, 10), at(0, 10)]);
    expect(nearest(back, at(300, 6), 280).at).toBeLessThan(400);
    expect(nearest(back, at(300, 6), 1650).at).toBeGreaterThan(1600);
  });

  it("o que falta começa no ponto da moto e termina no destino", () => {
    const rest = restOf(L, 1500);
    expect(rest).toHaveLength(2);
    expect(rest[0].lng).toBeCloseTo(500 * M, 7);
    expect(rest.at(-1)).toEqual(L.points[2]);
    expect(restOf(L, 0)).toEqual(L.points);
  });
});

describe("acompanhar", () => {
  const go = (points: { lat: number; lng: number }[], line = L) => points.reduce((s, p) => ride(s, line, p), startRide());

  it("no caminho: o trecho feito cresce, e não volta com o tremor do GPS", () => {
    const s = go([at(100, 5), at(300, -8), at(285, 4)]);
    expect(s.at).toBeCloseTo(300, 0);
    expect(s.on).toBe(true);
    expect(s.lost).toBe(false);
  });

  it("mais de 60 m fora: só na segunda leitura seguida", () => {
    expect(OFF_ROUTE_M).toBe(60);
    const far = at(300, 90);
    expect(go([at(100, 0), far]).lost).toBe(false);
    expect(go([at(100, 0), far, at(300, 10), far]).lost).toBe(false);
    expect(go([at(100, 0), far, at(320, 95)]).lost).toBe(true);
    expect(go([at(100, 0), at(200, 55), at(250, 55)]).lost).toBe(false);
  });

  it("saiu de longe da rua (sítio): não pede outra rota enquanto se aproxima", () => {
    expect(go([at(100, 300), at(110, 250), at(120, 200)]).lost).toBe(false);
    expect(go([at(100, 300), at(100, 380), at(100, 420)]).lost).toBe(true);
  });

  it("longe da linha, o trecho feito não some", () => {
    expect(go([at(700, 400)])).toMatchObject({ at: 0, on: false });
  });

  it("linha vazia não quebra", () => {
    expect(ride(startRide(), lineOf([]), at(1, 1))).toMatchObject({ at: 0, on: false, lost: false });
  });
});
