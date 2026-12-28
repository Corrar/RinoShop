/** Conferência da foto no aparelho: só avisa. As imagens são geradas aqui, nenhuma é de gente ou documento de verdade. */
import { describe, expect, it } from "vitest";
import { PHOTO_TEXT, photoProblem, type Pixels } from "@/lib/photo-check";

const W = 800;
const H = 600;
type Gray = Float64Array;

/** Número "sorteado" sempre igual, para o teste não mudar de um dia para o outro */
function dice(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Um papel claro numa mesa mais escura, com linhas de "letras", como um documento */
function paper(paperTone = 205, table = 90, letter = 45): Gray {
  const g = new Float64Array(W * H);
  const r = dice(7);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = x > 90 && x < 710 && y > 60 && y < 540 ? paperTone : table;
  for (let line = 90; line < 510; line += 26)
    for (let x = 120; x < 680; x += 9)
      if (r() > 0.25) {
        const wide = 2 + Math.floor(r() * 4);
        for (let y = line; y < line + 11; y++) for (let k = 0; k < wide; k++) g[y * W + x + k] = letter;
      }
  return g;
}

/** Um rosto simples: fundo liso, oval clara, cabelo, olhos e boca */
function face(): Gray {
  const g = new Float64Array(W * H);
  const r = dice(3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const oval = ((x - 400) / 150) ** 2 + ((y - 300) / 200) ** 2;
      let v = 130 + (x / W) * 40;
      if (oval < 1) v = 185 - Math.abs(x - 400) / 6;
      if (oval < 1 && y < 170) v = 40 + r() * 45;
      if ((Math.abs(x - 340) < 22 || Math.abs(x - 460) < 22) && Math.abs(y - 270) < 8) v = 35;
      if (Math.abs(x - 400) < 45 && Math.abs(y - 400) < 6) v = 90;
      g[y * W + x] = v;
    }
  return g;
}

/** Desfoque: média dos vizinhos, `times` vezes. Só na horizontal = mão que tremeu */
function blur(src: Gray, radius: number, sides: "both" | "x" = "both", times = 3): Gray {
  let g = src;
  for (let pass = 0; pass < times; pass++)
    for (const across of sides === "x" ? [true] : [true, false]) {
      const out = new Float64Array(g.length);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          let sum = 0;
          let n = 0;
          for (let k = -radius; k <= radius; k++) {
            const xx = across ? x + k : x;
            const yy = across ? y : y + k;
            if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
            sum += g[yy * W + xx];
            n++;
          }
          out[y * W + x] = sum / n;
        }
      g = out;
    }
  return g;
}

/** Do cinza para os pontos que o navegador entrega, com o grão de uma câmera comum */
function pixels(g: Gray, light = (v: number) => v, grain = 3): Pixels {
  const r = dice(11);
  const data = new Uint8ClampedArray(g.length * 4);
  for (let i = 0; i < g.length; i++) {
    const v = light(g[i]) + (r() - 0.5) * 2 * grain;
    data.fill(v, i * 4, i * 4 + 3);
    data[i * 4 + 3] = 255;
  }
  return { data, width: W, height: H };
}
const big = { width: 3000, height: 2250 };

describe("foto antes de enviar", () => {
  it("documento e rosto nítidos passam sem aviso", () => {
    expect(photoProblem(pixels(paper()), big)).toBeNull();
    expect(photoProblem(pixels(face()), big)).toBeNull();
  });
  it("papel branco escaneado não é foto estourada", () => {
    expect(photoProblem(pixels(paper(254, 254, 30)), big)).toBeNull();
  });
  it("mesa escura com o papel bem iluminado não é foto escura", () => {
    expect(photoProblem(pixels(paper(190, 8, 30)), big)).toBeNull();
  });
  it("muito escura", () => {
    expect(photoProblem(pixels(paper(), (v) => v * 0.15), big)).toBe("DARK");
    expect(photoProblem(pixels(face(), (v) => v * 0.15), big)).toBe("DARK");
  });
  it("muito clara", () => {
    expect(photoProblem(pixels(paper(), (v) => v + 185), big)).toBe("BRIGHT");
    expect(photoProblem(pixels(face(), (v) => v + 200), big)).toBe("BRIGHT");
  });
  it("tremida ou fora de foco", () => {
    expect(photoProblem(pixels(blur(paper(), 4)), big)).toBe("BLUR");
    expect(photoProblem(pixels(blur(face(), 4)), big)).toBe("BLUR");
    expect(photoProblem(pixels(blur(paper(), 6, "x")), big)).toBe("BLUR");
  });
  it("um desfoque leve, que ainda se lê, não incomoda", () => {
    expect(photoProblem(pixels(blur(paper(), 1, "both", 1)), big)).toBeNull();
  });
  it("pequena: vale o tamanho da foto original, deitada ou em pé", () => {
    expect(photoProblem(pixels(paper()), { width: 500, height: 375 })).toBe("SMALL");
    expect(photoProblem(pixels(paper()), { width: 375, height: 500 })).toBe("SMALL");
    expect(photoProblem(pixels(paper()), { width: 1280, height: 960 })).toBeNull();
  });
  it("cada aviso diz o que aconteceu, sem dizer que a foto foi recusada", () => {
    for (const t of Object.values(PHOTO_TEXT)) {
      expect(t.length).toBeLessThan(90);
      expect(t).not.toMatch(/recusad|inválid|errad|obrigat/i);
    }
  });
});
