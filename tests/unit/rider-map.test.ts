/** Mapa do app de quem entrega: enquadrar os pontos, não sair do lugar à toa e etiquetas que cabem. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mapTiles, place, unproject, viewOf } from "@/components/site/map-tiles";
import { frame, inView, keepView, mapLabel, placeLabels, type RiderPin } from "@/components/site/map-pins";
import { RiderMap } from "@/components/motoboy-app/rider-map";
import { encodePath } from "@/lib/route-text";

const store: RiderPin = { id: "l", kind: "store", label: "Coleta", lat: -21.7253, lng: -50.7225 };
const door: RiderPin = { id: "e", kind: "door", label: "Entrega", lat: -21.7312, lng: -50.7168 };
const me: RiderPin = { id: "m", kind: "me", label: "Você", lat: -21.7222, lng: -50.7261 };
const size = { w: 420, h: 700 };
const cover = { top: 90, bottom: 320 };
const at = (v: ReturnType<typeof frame>, p: RiderPin, s = size) => {
  const d = place(v, p);
  return { x: s.w / 2 + d.x, y: s.h / 2 + d.y };
};

describe("enquadrar", () => {
  it("todos os pontos ficam na parte descoberta, em tela alta, baixa e estreita", () => {
    for (const [s, c] of [
      [{ w: 420, h: 700 }, cover],
      [{ w: 360, h: 700 }, cover],
      [{ w: 360, h: 170 }, { top: 68, bottom: 28 }],
    ] as const) {
      const v = frame([store, door, me], s, c);
      for (const p of [store, door, me]) {
        const { x, y } = at(v, p, s);
        // o pino inteiro (raio 18) aparece
        expect(x).toBeGreaterThan(18);
        expect(x).toBeLessThan(s.w - 18);
        expect(y).toBeGreaterThan(c.top + 18);
        expect(y).toBeLessThan(s.h - c.bottom - 18);
      }
    }
  });

  it("um ponto só: zoom de bairro, no meio da parte descoberta", () => {
    const v = frame([store], size, cover);
    expect(v.z).toBe(15);
    const p = at(v, store);
    expect(p.x).toBeCloseTo(210, 3);
    expect(p.y).toBeGreaterThan(200);
    expect(p.y).toBeLessThan(280);
  });

  it("pontos longe: afasta até caber; pontos colados: não aproxima demais", () => {
    const far = { ...door, lat: -21.95, lng: -50.4 };
    const v = frame([store, far], size, cover);
    expect(v.z).toBeLessThan(13);
    expect(at(v, far).y).toBeLessThan(700 - cover.bottom);
    expect(frame([store, { ...door, lat: store.lat, lng: store.lng }], size, cover).z).toBe(16);
  });

  it("celular pequeno: aproxima o bastante para os dois círculos não se cobrirem", () => {
    const s = { w: 360, h: 200 };
    for (const lat of [-21.7312, -21.7345, -21.738, -21.745]) {
      const v = frame([store, { ...door, lat }], s, { top: 68, bottom: 28 });
      const [a, b] = [at(v, store, s), at(v, { ...door, lat }, s)];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(36);
    }
  });

  it("zoom entre dois níveis: os blocos esticam e continuam cobrindo a caixa, encostados", () => {
    const tiles = mapTiles({ ...frame([store], size, cover), z: 15.25 }, size);
    const side = 256 * 2 ** 0.25;
    for (const t of tiles) {
      expect(t.src).toContain("/15/");
      expect(t.side).toBeGreaterThanOrEqual(side);
    }
    const xs = [...new Set(tiles.map((t) => t.x))].sort((a, b) => a - b);
    expect(xs[0]).toBeLessThanOrEqual(0);
    expect(xs.at(-1)! + side).toBeGreaterThanOrEqual(size.w);
    expect(xs[1] - xs[0]).toBeCloseTo(side, 6);
  });

  it("botão à direita: o pino do trajeto mais largo que alto não fica embaixo dele", () => {
    const [s, c] = [{ w: 360, h: 200 }, { top: 68, bottom: 28, right: 56 }];
    const wide = { ...store, lat: store.lat + 0.001, lng: store.lng + 0.02 };
    const v = frame([store, wide], s, c);
    const xs = [store, wide].map((p) => s.w / 2 + place(v, p).x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(18);
    expect(Math.max(...xs)).toBeLessThanOrEqual(360 - 56 - 18);
    expect(inView(frame([store, wide], s, { ...c, right: 0 }), [store, wide], s, c)).toBe(false);
    expect(keepView(keepView(null, [store], s, { ...c, right: 0 }), [store], s, c).key).not.toBe(keepView(null, [store], s, { ...c, right: 0 }).key);
  });

  it("do pixel de volta para o ponto (o centro que vai para o mapa do Google)", () => {
    const p = unproject(viewOf(store, 15.25));
    expect(p.lat).toBeCloseTo(store.lat, 8);
    expect(p.lng).toBeCloseTo(store.lng, 8);
  });

  it("painel cobrindo quase tudo não quebra a conta", () => {
    const v = frame([store, door], { w: 360, h: 300 }, { top: 90, bottom: 290 });
    expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
  });

  it("não pede os blocos escondidos pelo painel", () => {
    const v = frame([store, door], size, cover);
    expect(mapTiles(v, size, cover.bottom).length).toBeLessThan(mapTiles(v, size).length);
    expect(mapTiles(v, size, cover.bottom).length).toBeLessThanOrEqual(9);
  });
});

describe("ficar no lugar", () => {
  const first = keepView(null, [store, door, me], size, cover);

  it("lista atualizada sem mudança, ou moto andando pouco: o mesmo mapa", () => {
    expect(keepView(first, [{ ...store }, { ...door }, { ...me }], size, { ...cover })).toBe(first);
    expect(keepView(first, [store, door, { ...me, lng: me.lng + 0.0006 }], size, cover)).toBe(first);
  });

  it("entrega nova, ponto fora da tela ou painel de outro tamanho: enquadra de novo", () => {
    expect(keepView(first, [store, me, { ...door, id: "e2", lat: -21.728 }], size, cover)).not.toBe(first);
    expect(keepView(first, [store, door, { ...me, lng: me.lng - 0.05 }], size, cover)).not.toBe(first);
    expect(keepView(first, [store, door, me], size, { ...cover, bottom: 200 })).not.toBe(first);
  });

  it("enquadrar de novo sempre termina: a segunda conta devolve o mesmo mapa", () => {
    for (const s of [size, { w: 360, h: 300 }]) {
      const pins = [store, door, { ...me, lat: -22.4 }];
      const a = keepView(first, pins, s, { top: 90, bottom: 290 });
      expect(keepView(a, pins, s, { top: 90, bottom: 290 })).toBe(a);
    }
  });
});

describe("etiquetas", () => {
  const area = { left: 0, top: 90, right: 360, bottom: 380 };
  const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it("não se sobrepõem, não cobrem outro pino e não saem da parte descoberta", () => {
    const layouts = [
      [{ x: 100, y: 200 }, { x: 130, y: 215 }, { x: 160, y: 190 }],
      [{ x: 30, y: 120 }, { x: 330, y: 360 }, { x: 30, y: 165 }],
      [{ x: 180, y: 240 }, { x: 180, y: 240 }, { x: 180, y: 240 }],
    ];
    for (const points of layouts) {
      const boxes = placeLabels(points.map((p, i) => ({ ...p, label: { w: [168, 82, 50][i], h: 26 } })), area);
      const shown = boxes.filter((b) => b !== null);
      expect(shown.length).toBeGreaterThan(0);
      shown.forEach((a, i) => {
        expect(a.x).toBeGreaterThanOrEqual(area.left);
        expect(a.x + a.w).toBeLessThanOrEqual(area.right);
        expect(a.y).toBeGreaterThanOrEqual(area.top);
        expect(a.y + a.h).toBeLessThanOrEqual(area.bottom);
        shown.slice(i + 1).forEach((b) => expect(hit(a, b)).toBe(false));
        for (const p of points) expect(hit(a, { x: p.x - 18, y: p.y - 18, w: 36, h: 36 })).toBe(false);
      });
    }
  });

  it("mapa baixo com os dois pinos quase juntos: as duas etiquetas aparecem", () => {
    const low = { left: 0, top: 68, right: 360, bottom: 142 };
    const boxes = placeLabels([{ x: 172, y: 96, label: { w: 59, h: 26 } }, { x: 188, y: 114, label: { w: 67, h: 26 } }], low, [{ x: 244, y: 114, w: 116, h: 28 }]);
    expect(boxes.every(Boolean)).toBe(true);
  });

  it("não cobre o crédito do mapa", () => {
    const credit = { x: 236, y: 352, w: 124, h: 28 };
    const [box] = placeLabels([{ x: 300, y: 330, label: { w: 67, h: 26 } }], area, [credit]);
    expect(box && hit(box, credit)).toBe(false);
  });

  it("a etiqueta de um pino abre espaço para a do outro: Coleta e Entrega sempre aparecem", () => {
    const low = { left: 0, top: 68, right: 360, bottom: 172 };
    for (const k of [1, 1.3]) {
      const label = (w: number) => ({ w: Math.ceil(w * k), h: Math.ceil(26 * k) });
      const credit = { x: 352 - 108 * k, y: 172 - 28 * k, w: 108 * k, h: 28 * k };
      for (const d of [{ x: 208, y: 148 }, { x: 190, y: 120 }, { x: 96, y: 148 }, { x: 152, y: 148 }]) {
        const boxes = placeLabels([{ x: 152, y: 92, label: label(59) }, { ...d, label: label(67) }], low, [credit]);
        expect(boxes.every(Boolean)).toBe(true);
        expect(hit(boxes[0]!, boxes[1]!)).toBe(false);
      }
    }
  });

  it("muitos pinos no mesmo lugar: a conta termina logo", () => {
    const start = performance.now();
    placeLabels(Array.from({ length: 14 }, (_, i) => ({ x: 180 + i, y: 240, label: { w: 82, h: 26 } })), area);
    expect(performance.now() - start).toBeLessThan(300);
  });

  it("letra grande do aparelho: a caixa segue o tamanho medido, sem cobrir o pino", () => {
    const [box] = placeLabels([{ x: 180, y: 240, label: { w: 95, h: 34 } }], area);
    expect(box).toMatchObject({ w: 95, h: 34 });
    expect(box!.y + 34).toBeLessThanOrEqual(240 - 18);
  });

  it("sem texto, sem etiqueta", () => {
    expect(placeLabels([{ x: 100, y: 200, label: undefined }], area)).toEqual([null]);
  });
});

describe("tela", () => {
  const html = (pins: RiderPin[], center?: { lat: number; lng: number }) => renderToStaticMarkup(createElement(RiderMap, { pins, bottom: 100, center }));

  it("quem não vê o mapa sabe o que há nele", () => {
    expect(mapLabel([store, door, me])).toBe("Mapa com Coleta, Entrega e Você");
    expect(mapLabel([{ ...store, label: undefined }, { ...door, label: undefined }])).toBe("Mapa com loja e endereço da entrega");
    expect(mapLabel([])).toBe("Mapa da região");
    expect(html([store])).toContain('aria-label="Mapa com Coleta"');
  });

  it("sem linha entre a loja e o endereço: linha é só trajeto de verdade", () => {
    expect(html([store, door])).not.toMatch(/<line|dasharray/);
  });

  it("com trajeto, o crédito da Geoapify com link fica junto do OpenStreetMap; sem trajeto, só o do mapa", () => {
    const route = { path: encodePath([store, door]), meters: 900, to: door, exact: true };
    const out = renderToStaticMarkup(createElement(RiderMap, { pins: [door], route }));
    expect(out).toMatch(/Powered by <a href="https:\/\/www\.geoapify\.com\/"[^>]*>Geoapify<\/a>/);
    expect(out).toMatch(/<a href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>© OpenStreetMap<\/a>/);
    expect(html([store, door])).not.toContain("Geoapify");
  });

  it("sem pinos mostra o centro da cidade, se ele vier", () => {
    const out = html([], { lat: store.lat, lng: store.lng });
    expect(out).toContain('aria-label="Mapa da região"');
    expect(out).toContain("© OpenStreetMap");
  });

  it("sem pontos, ou com ponto inválido, só o fundo: sem mapa nem crédito", () => {
    expect(html([store])).toContain("© OpenStreetMap");
    for (const pins of [[], [{ ...store, lat: NaN }]]) {
      expect(html(pins)).not.toMatch(/OpenStreetMap|role="img"|<img/);
      expect(html(pins)).toContain("<div");
    }
  });
});
