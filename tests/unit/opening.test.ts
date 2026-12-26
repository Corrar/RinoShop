import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { APPLE_SPLASH } from "@/lib/apple-splash";
import { WORDMARK_BODY_PATH } from "@/components/brand/wordmark-path";
import { LETTERS, LOGO, OPENING_MS, PACE, TAG_BOX, TAG_START_W, WALL, WINDOW_PATH, CSS_GONE_MS, openingGone, openingLeft } from "@/components/intro/opening";

/** caixa de um caminho só com M/L/Z */
function box(d: string) {
  const n = (d.match(/-?[\d.]+/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  return { x0: Math.min(...xs), x1: Math.max(...xs) };
}

describe("abertura no celular", () => {
  it("as letras separadas cabem no recorte e remontam o logotipo inteiro", () => {
    for (const l of LETTERS) {
      expect(box(l.d).x0).toBeGreaterThanOrEqual(l.x);
      expect(box(l.d).x1).toBeLessThanOrEqual(l.x + l.w);
    }
    // tirando "v" e "i" (redesenhados separados), todo o resto vem do desenho da marca
    const all = LETTERS.map((l) => l.d).join("");
    const parts = WORDMARK_BODY_PATH.split(/(?=M)/);
    expect(parts).toHaveLength(7);
    for (const p of parts.filter((p) => box(p).x0 > 1)) expect(all).toContain(p);
  });

  it("a etiqueta encolhe em volta do meio do corpo e termina no tamanho e no lugar do pingo", () => {
    expect(TAG_BOX.left + TAG_BOX.origin.x).toBeCloseTo(TAG_BOX.at.x);
    expect(TAG_BOX.top + TAG_BOX.origin.y).toBeCloseTo(TAG_BOX.at.y);
    expect(TAG_BOX.w * TAG_BOX.scale).toBeCloseTo((38.8 / 373) * LOGO.w);
    // canto de cima à esquerda da etiqueta pronta: onde o desenho do logotipo a põe
    expect(TAG_BOX.at.x - TAG_BOX.origin.x * TAG_BOX.scale).toBeCloseTo((77 / 373) * LOGO.w);
  });

  it("a vitrine é só o contorno da etiqueta, sem o furo", () => {
    expect(WINDOW_PATH.match(/M/g)).toHaveLength(1);
    expect(WINDOW_PATH.endsWith("Z")).toBe(true);
  });

  it("a parede cobre a tela toda quando o fundo vermelho sai, mesmo num tablet", () => {
    // meia diagonal do maior tablet que usa esta abertura (1023x1366), com a etiqueta já em escala 1
    const need = Math.hypot(1023, 1366) / 2;
    const o = TAG_BOX.origin;
    const x0 = Math.min(...WALL.map((b) => b.left)) - o.x, x1 = Math.max(...WALL.map((b) => b.left + b.width)) - o.x;
    const y0 = Math.min(...WALL.map((b) => b.top)) - o.y, y1 = Math.max(...WALL.map((b) => b.top + b.height)) - o.y;
    for (const side of [-x0, x1, -y0, y1]) expect(side).toBeGreaterThan(need);
  });

  it("a imagem de abertura do iPhone é o primeiro quadro: a etiqueta no centro da página (abaixo da barra de status), no mesmo tamanho", async () => {
    const s = APPLE_SPLASH.find((x) => x.url.includes("1170x2532"))!;
    const { data, info } = await sharp(`public${s.url}`).greyscale().raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, x1 = 0, y0 = info.height, y1 = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] < 200) continue;
      const p = i / info.channels, x = p % info.width, y = Math.floor(p / info.width);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    expect((x1 - x0) / 3).toBeCloseTo(TAG_START_W, -0.5);
    expect((x0 + x1) / 2).toBeCloseTo(info.width / 2, -0.5);
    expect((y0 + y1) / 2).toBeCloseTo((info.height + 47 * 3) / 2, -0.5);
  });

  it("celular lento: desconta o tempo que a tela vermelha já ficou no ar", () => {
    expect(openingLeft(1450, 0)).toBe(1450);
    expect(openingLeft(1450, 600)).toBe(850);
    expect(openingLeft(1450, 3000)).toBe(0);
    expect(openingLeft(1450, null)).toBe(1450);
  });

  it("o ritmo do código e o do CSS são o mesmo, e a abertura acaba antes de o CSS a esconder", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain(`--ritmo: ${PACE};`);
    expect(OPENING_MS.splash).toBeLessThan(CSS_GONE_MS.phone);
    expect(OPENING_MS.bar).toBeLessThan(OPENING_MS.out);
  });

  it("depois que o CSS já escondeu a tela vermelha, ela não volta", () => {
    expect(openingGone(4499, false)).toBe(false);
    expect(openingGone(4500, false)).toBe(true);
    expect(openingGone(4500, true)).toBe(false);
    expect(openingGone(5500, true)).toBe(true);
    expect(openingGone(null, false)).toBe(false);
    // os tempos daqui e os do CSS andam juntos
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain(`rs-splash-out 360ms ease ${CSS_GONE_MS.phone / 1000}s forwards`);
    expect(css).toContain(`rs-splash-out 400ms ease ${CSS_GONE_MS.desk / 1000}s forwards`);
  });
});
