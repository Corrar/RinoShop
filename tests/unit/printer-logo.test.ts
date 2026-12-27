import { describe, expect, it } from "vitest";
import { dither, logoInk, scaleInk } from "@/lib/printer/logo";

type Rgba = [number, number, number, number];
/** quadrado de 60 com uma figura no meio */
function art(back: Rgba, front: Rgba, inside = (x: number, y: number) => x >= 20 && x < 40 && y >= 20 && y < 40) {
  const px = new Uint8ClampedArray(60 * 60 * 4);
  for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) px.set(inside(x, y) ? front : back, (y * 60 + x) * 4);
  return px;
}
const share = (a: ArrayLike<number>) => Array.from(a).reduce((n, v) => n + v, 0) / a.length;
const ring = (x: number, y: number) => Math.hypot(x - 30, y - 30) < 14 && Math.hypot(x - 30, y - 30) > 7;

describe("logo no papel", () => {
  it("figura escura em fundo claro ou transparente: sai preta, recortada, e o fundo é papel", () => {
    for (const back of [[255, 255, 255, 255], [0, 0, 0, 0], [250, 248, 240, 255]] as Rgba[]) {
      const ink = logoInk(art(back, [20, 20, 20, 255], ring), 60, 60)!;
      expect([ink.w, ink.h].every((n) => n >= 26 && n <= 30)).toBe(true);
      expect(ink.data[0]).toBe(0);
      expect(ink.data[Math.floor(ink.h / 2) * ink.w + 3]).toBeGreaterThan(0.9);
      expect(ink.data[Math.floor(ink.h / 2) * ink.w + Math.floor(ink.w / 2)]).toBe(0);
    }
  });
  it("fundo escuro ou colorido não vira bloco preto: quem imprime é a figura", () => {
    for (const [back, front] of [[[0, 0, 0, 255], [255, 255, 255, 255]], [[230, 60, 20, 255], [255, 255, 255, 255]], [[30, 60, 160, 255], [250, 200, 40, 255]]] as [Rgba, Rgba][]) {
      const ink = logoInk(art(back, front, ring), 60, 60)!;
      expect(share(ink.data)).toBeLessThan(0.65);
      expect(ink.data[0]).toBe(0);
      expect(Math.max(...ink.data)).toBeGreaterThan(0.9);
    }
  });
  it("figura branca em fundo transparente não some", () => {
    const ink = logoInk(art([0, 0, 0, 0], [255, 255, 255, 255], ring), 60, 60)!;
    expect(Math.max(...ink.data)).toBeGreaterThan(0.9);
  });
  it("selo redondo escuro com letra clara: imprime a letra, não o disco", () => {
    const px = art([0, 0, 0, 0], [15, 15, 15, 255], (x, y) => Math.hypot(x - 30, y - 30) < 28);
    for (let y = 26; y < 34; y++) for (let x = 15; x < 45; x++) px.set([255, 255, 255, 255], (y * 60 + x) * 4);
    const ink = logoInk(px, 60, 60)!;
    expect(share(ink.data)).toBeLessThan(0.5);
    expect(ink.data[Math.floor(ink.h / 2) * ink.w + Math.floor(ink.w / 2)]).toBeGreaterThan(0.9);
  });
  it("foto escura de ponta a ponta clareia: menos da metade do papel leva tinta", () => {
    const px = new Uint8ClampedArray(60 * 60 * 4);
    for (let i = 0; i < 3600; i++) px.set([(i * 37) % 90, (i * 53) % 80, (i * 71) % 70, 255], i * 4);
    const ink = logoInk(px, 60, 60)!;
    expect(share(dither(ink))).toBeLessThan(0.5);
  });
  it("imagem vazia ou de uma cor só: sem logo", () => {
    expect(logoInk(new Uint8ClampedArray(60 * 60 * 4), 60, 60)).toBeNull();
    expect(logoInk(art([90, 20, 20, 255], [90, 20, 20, 255]), 60, 60)).toBeNull();
    expect(logoInk(new Uint8ClampedArray(0), 0, 0)).toBeNull();
  });
  it("meio-tom vira pontos na mesma proporção; preto e branco puros ficam puros", () => {
    const flat = (v: number) => ({ w: 40, h: 40, data: new Float32Array(1600).fill(v) });
    expect(share(dither(flat(0)))).toBe(0);
    expect(share(dither(flat(1)))).toBe(1);
    expect(share(dither(flat(0.5)))).toBeCloseTo(0.5, 1);
    expect(share(dither(flat(0.25)))).toBeCloseTo(0.25, 1);
  });
  it("muda de tamanho pela média, sem perder tinta", () => {
    const ink = { w: 4, h: 4, data: Float32Array.from([1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) };
    expect([...scaleInk(ink, 2, 2).data]).toEqual([1, 0, 0, 0]);
    expect(scaleInk(ink, 7, 5)).toMatchObject({ w: 7, h: 5 });
  });
});
