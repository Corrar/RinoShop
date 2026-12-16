import { describe, expect, it } from "vitest";
import { CROP_PRESETS, DISPLAY_RATIOS, clampCrop, coverScale, cropRect, fallbackType, frameOf, imageBox, outputSize, zoomTo } from "@/lib/image-crop";

const square = frameOf("square"); // 1000 × 1000
const wide = frameOf("wide"); // 1000 × 437,5

describe("moldura do recorte", () => {
  it("cada lugar tem o seu formato", () => {
    expect(square).toEqual({ w: 1000, h: 1000 });
    expect(wide.w / wide.h).toBeCloseTo(16 / 7, 5);
    expect(frameOf("banner").w / frameOf("banner").h).toBeCloseTo(4 / 3, 5);
    expect(CROP_PRESETS.square.out).toEqual({ w: 512, h: 512 });
  });

  it("a moldura do banner fica entre as caixas em que a foto aparece (celular e computador)", () => {
    const a = CROP_PRESETS.banner.aspect;
    expect(a).toBeGreaterThanOrEqual(DISPLAY_RATIOS.banner.phone);
    expect(a).toBeLessThanOrEqual(DISPLAY_RATIOS.banner.desktop);
  });

  it("guia da capa: no computador aparece a faixa do meio, com a largura toda", () => {
    const safe = CROP_PRESETS.wide.safe!;
    expect(safe.w).toBe(1);
    // a faixa tem a proporção da capa no computador
    expect((frameOf("wide").w * safe.w) / (frameOf("wide").h * safe.h)).toBeCloseTo(DISPLAY_RATIOS.cover.desktop, 5);
  });

  it("guia do banner: área visível no celular e no computador, dentro da moldura", () => {
    const safe = CROP_PRESETS.banner.safe!;
    const f = frameOf("banner");
    expect(safe.w).toBeGreaterThan(0.5);
    expect(safe.w).toBeLessThanOrEqual(1);
    expect(safe.h).toBeLessThanOrEqual(1);
    // no celular a caixa mostra a altura toda e a largura da guia
    expect((f.w * safe.w) / f.h).toBeCloseTo(DISPLAY_RATIOS.banner.phone, 5);
    // no computador mostra a largura toda e a altura da guia
    expect(f.w / (f.h * safe.h)).toBeCloseTo(DISPLAY_RATIOS.banner.desktop, 5);
  });
});

describe("o que a tela mostra é o que vai para o arquivo", () => {
  it("posição da foto na moldura bate com o retângulo recortado", () => {
    const img = { w: 3000, h: 4000 };
    const frame = frameOf("wide");
    const state = clampCrop(img, frame, { zoom: 1.7, x: -120, y: 260 });
    const box = imageBox(img, frame, state);
    const r = cropRect(img, frame, state);
    const s = (box.width / 100) * frame.w / img.w; // escala usada na tela
    expect((-box.left / 100) * frame.w / s).toBeCloseTo(r.sx, 6);
    expect((-box.top / 100) * frame.h / s).toBeCloseTo(r.sy, 6);
    expect(frame.w / s).toBeCloseTo(r.sw, 6);
  });
});

describe("a foto sempre cobre a moldura", () => {
  it("escala mínima: o lado mais justo encosta na moldura", () => {
    expect(coverScale({ w: 2000, h: 1000 }, square)).toBe(1); // a altura manda
    expect(coverScale({ w: 500, h: 2000 }, square)).toBe(2); // a largura manda
  });

  it("zoom fica entre 1 e o máximo", () => {
    const img = { w: 2000, h: 1000 };
    expect(clampCrop(img, square, { zoom: 0.2, x: 0, y: 0 }).zoom).toBe(1);
    expect(clampCrop(img, square, { zoom: 99, x: 0, y: 0 }).zoom).toBe(4);
  });

  it("arrastar não deixa faixa vazia: para no limite da foto", () => {
    const img = { w: 2000, h: 1000 }; // na moldura quadrada sobra 500 para cada lado na horizontal
    expect(clampCrop(img, square, { zoom: 1, x: 9999, y: 300 })).toEqual({ zoom: 1, x: 500, y: 0 });
    expect(clampCrop(img, square, { zoom: 1, x: -9999, y: -300 })).toEqual({ zoom: 1, x: -500, y: 0 });
  });

  it("com zoom dá para arrastar nos dois sentidos", () => {
    const c = clampCrop({ w: 1000, h: 1000 }, square, { zoom: 2, x: 9999, y: -9999 });
    expect(c).toEqual({ zoom: 2, x: 500, y: -500 });
  });
});

describe("retângulo que vai para o arquivo", () => {
  it("sem mexer, recorta o centro", () => {
    expect(cropRect({ w: 2000, h: 1000 }, square, { zoom: 1, x: 0, y: 0 })).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 });
  });

  it("arrastar a foto para a direita mostra o lado esquerdo dela", () => {
    expect(cropRect({ w: 2000, h: 1000 }, square, { zoom: 1, x: 500, y: 0 }).sx).toBe(0);
    expect(cropRect({ w: 2000, h: 1000 }, square, { zoom: 1, x: -500, y: 0 }).sx).toBe(1000);
  });

  it("zoom 2 pega metade da área, ainda no centro", () => {
    expect(cropRect({ w: 1000, h: 1000 }, square, { zoom: 2, x: 0, y: 0 })).toEqual({ sx: 250, sy: 250, sw: 500, sh: 500 });
  });

  it("capa: o recorte tem o formato da moldura e nunca sai da foto", () => {
    const img = { w: 3000, h: 4000 }; // foto em pé do celular
    for (const state of [
      { zoom: 1, x: 0, y: 0 },
      { zoom: 1, x: 0, y: 99999 },
      { zoom: 3.3, x: -99999, y: 99999 },
    ]) {
      const r = cropRect(img, wide, clampCrop(img, wide, state));
      expect(r.sw / r.sh).toBeCloseTo(16 / 7, 5);
      expect(r.sx).toBeGreaterThanOrEqual(-1e-6);
      expect(r.sy).toBeGreaterThanOrEqual(-1e-6);
      expect(r.sx + r.sw).toBeLessThanOrEqual(img.w + 1e-6);
      expect(r.sy + r.sh).toBeLessThanOrEqual(img.h + 1e-6);
    }
  });
});

describe("zoom mantém o ponto do centro", () => {
  it("aproximar não desloca o que estava no meio", () => {
    const img = { w: 2000, h: 1000 };
    const before = { zoom: 1, x: 200, y: 0 };
    const after = zoomTo(img, square, before, 2);
    const mid = (r: { sx: number; sw: number }) => r.sx + r.sw / 2;
    expect(mid(cropRect(img, square, after))).toBeCloseTo(mid(cropRect(img, square, before)), 5);
  });

  it("afastar volta para dentro dos limites", () => {
    const img = { w: 1000, h: 1000 };
    expect(zoomTo(img, square, { zoom: 2, x: 500, y: 500 }, 1)).toEqual({ zoom: 1, x: 0, y: 0 });
  });
});

describe("tamanho de saída", () => {
  it("reduz para o tamanho do lugar", () => {
    expect(outputSize({ sw: 2000, sh: 2000 }, CROP_PRESETS.square.out)).toEqual({ w: 512, h: 512 });
    expect(outputSize({ sw: 3200, sh: 1400 }, CROP_PRESETS.wide.out)).toEqual({ w: 1600, h: 700 });
  });

  it("não amplia foto pequena (ficaria borrada à toa)", () => {
    expect(outputSize({ sw: 300, sh: 300 }, CROP_PRESETS.square.out)).toEqual({ w: 300, h: 300 });
    expect(outputSize({ sw: 800, sh: 350 }, CROP_PRESETS.wide.out)).toEqual({ w: 800, h: 350 });
  });
});

describe("formato do arquivo quando o navegador não gera WebP", () => {
  it("foto JPEG continua JPEG; o resto vira PNG para não perder a transparência da logo", () => {
    expect(fallbackType("image/jpeg")).toBe("image/jpeg");
    expect(fallbackType("image/png")).toBe("image/png");
    expect(fallbackType("image/webp")).toBe("image/png");
  });
});
