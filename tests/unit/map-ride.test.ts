/** A moto em cima do trajeto e o enquadramento com a linha: o que muda a cada leitura do GPS. */
import { describe, expect, it } from "vitest";
import { keepView } from "@/components/site/map-pins";
import { linePath, moveMoto, spotOf, START } from "@/components/site/map-ride";
import { place, viewOf } from "@/components/site/map-tiles";
import { decodePath, encodePath, lineOf, pointAt, restOf } from "@/lib/route-text";

/** uma rua para o leste e, na esquina, outra para o sul */
const A = { lat: -21.72, lng: -50.73 };
const B = { lat: -21.72, lng: -50.72 };
const C = { lat: -21.73, lng: -50.72 };
const PATH = encodePath([A, B, C]);
const go = (fixes: { lat: number; lng: number }[], path = PATH, own = true) => fixes.reduce((m, f) => moveMoto(m, path, f, own), START);

describe("linha em formato compacto", () => {
  it("vai e volta igual, sem repetir ponto", () => {
    expect(decodePath(encodePath([A, B, B, C]))).toEqual([A, B, C]);
    // exemplo da documentação do formato
    expect(encodePath([{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }])).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(encodePath([])).toBe("");
  });
  it("na tela, a linha passa pelos pontos do mapa", () => {
    const view = viewOf(B, 15);
    const a = place(view, A);
    expect(linePath(view, { w: 300, h: 200 }, [A, B])).toBe(`M${(150 + a.x).toFixed(1)} ${(100 + a.y).toFixed(1)}L150.0 100.0`);
    expect(linePath(view, { w: 300, h: 200 }, [A])).toBe("");
  });
});

describe("a moto", () => {
  it("perto da rua, aparece em cima da linha; longe, onde o GPS disse", () => {
    const near = spotOf(go([{ lat: A.lat + 0.0001, lng: -50.725 }]))!;
    expect(near.p.lat).toBeCloseTo(A.lat, 6);
    expect(near.at).toBeGreaterThan(400);
    const off = { lat: A.lat + 0.0008, lng: -50.725 };
    expect(spotOf(go([off]))).toEqual({ p: off, at: null });
  });
  it("a mesma leitura não conta duas vezes, e nada muda na tela", () => {
    const m = go([{ lat: -21.72, lng: -50.725 }]);
    expect(moveMoto(m, PATH, { lat: -21.72, lng: -50.725 }, true)).toBe(m);
  });
  it("saiu do trajeto: pede outro uma vez só; trajeto novo começa do zero", () => {
    const away = [1, 2, 3].map((i) => ({ lat: -21.72 + i * 0.002, lng: -50.725 }));
    expect(go([{ lat: -21.72, lng: -50.725 }, away[0]]).told).toBe(false);
    const m = go([{ lat: -21.72, lng: -50.725 }, ...away]);
    expect(m.told).toBe(true);
    const next = moveMoto(m, encodePath([away[2], C]), away[2], true);
    expect(next).toMatchObject({ told: false, ride: { on: true, lost: false } });
  });
  it("pedido novo: a linha não é o caminho da pessoa, então a moto não gruda nem gasta a linha", () => {
    const m = go([{ lat: -21.72, lng: -50.725 }], PATH, false);
    expect([m.ride.at, spotOf(m)?.at, m.told]).toEqual([0, null, false]);
  });
  it("sem posição, sem moto; sem trajeto ou com trajeto ilegível, ponto cru e nenhuma linha", () => {
    expect(spotOf(moveMoto(START, PATH, null, true))).toBeNull();
    expect(spotOf(moveMoto(START, "", A, true))).toEqual({ p: A, at: null });
    expect(moveMoto(START, "?", A, true).line).toBeNull();
  });
});

describe("quem acompanha: a linha sempre sai da moto", () => {
  const see = (fixes: { lat: number; lng: number }[]) => fixes.reduce((m, f) => moveMoto(m, PATH, f, true, true), START);
  const on = (m: number) => pointAt(lineOf([A, B, C]), m);
  /** a ponta da linha que falta; null = sem linha */
  const tip = (m: ReturnType<typeof see>) => {
    const s = spotOf(m, true)!;
    return s.at === null ? null : { moto: s.p, ponta: restOf(m.line!, s.at)[0] };
  };
  it("em cima da rua, a ponta é a moto, mesmo com tremor do GPS para trás", () => {
    for (const fixes of [[on(300)], [on(300), on(700)], [on(300), on(260)]]) {
      const t = tip(see(fixes))!;
      expect(t.ponta).toEqual(t.moto);
    }
  });
  it("fora da rua, ou de volta no caminho já feito: nenhuma linha, e a moto onde ela está", () => {
    const away = { lat: A.lat + 0.0004, lng: on(500).lng };
    for (const p of [away, { ...away, lat: A.lat + 0.002 }, on(300)]) {
      const m = see([on(900), p]);
      expect([tip(m), spotOf(m, true)]).toEqual([null, { p, at: null }]);
    }
  });
  it("voltou pelo caminho já feito: na segunda leitura, pede outro trajeto", () => {
    expect(see([on(900), on(300)]).told).toBe(false);
    expect(see([on(900), on(300), on(250)]).told).toBe(true);
    expect(see([on(900), on(300), on(900), on(300)]).told).toBe(false);
    // no app de quem entrega nada muda
    expect(go([on(900), on(300), on(250)]).told).toBe(false);
  });
});

describe("enquadrar o trajeto", () => {
  const size = { w: 360, h: 380 };
  const cover = { top: 68, bottom: 28, right: 56 };
  const end = { id: "e", kind: "door" as const, ...C };
  it("a linha inteira aparece, mesmo quando faz volta longe dos pinos", () => {
    const loop = [A, { lat: -21.71, lng: -50.75 }, C];
    const v = keepView(null, [end], size, cover, { key: "x", points: loop });
    for (const p of loop) {
      const d = place(v, p);
      expect(d.x + 180).toBeGreaterThan(0);
      expect(d.x + 180).toBeLessThan(360 - 56);
      expect(d.y + 190).toBeGreaterThan(68);
      expect(d.y + 190).toBeLessThan(380 - 28);
    }
  });
  it("no caminho, a moto e o destino estão sempre no quadro, que aproxima aos poucos", () => {
    const line = lineOf([A, B, C]);
    let v = null as ReturnType<typeof keepView> | null;
    const zooms = new Set<number>();
    for (let m = 0; m < line.total; m += 20) {
      const me = { id: "eu", kind: "me" as const, ...pointAt(line, m) };
      v = keepView(v, [end, me], size, cover, { key: "x", points: restOf(line, m) });
      zooms.add(v.z);
      for (const p of [me, end]) {
        const d = place(v, p);
        expect([m, Math.abs(d.x + 180 - 152) < 152 - 18, d.y + 190 > 68 + 18 && d.y + 190 < 352 - 18]).toEqual([m, true, true]);
      }
    }
    // chegou perto: ruas bem visíveis
    expect(v!.z).toBeGreaterThan(15);
    expect(zooms.size).toBeGreaterThan(2);
    expect(zooms.size).toBeLessThan(6);
  });
  it("a linha encolhe e o mapa fica no lugar; outro trajeto enquadra de novo", () => {
    const v = keepView(null, [end], size, cover, { key: "x", points: [A, B, C] });
    expect(keepView(v, [end], size, cover, { key: "x", points: [B, C] })).toBe(v);
    expect(keepView(v, [end], size, cover, { key: "y", points: [B, C] })).not.toBe(v);
  });
});
