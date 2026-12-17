import { describe, expect, it } from "vitest";
import {
  CROP_PRESETS,
  DISPLAY_RATIOS,
  clampCrop,
  cleanHint,
  coverScale,
  cropRect,
  drawPlan,
  edgeColor,
  edgeTransparent,
  fallbackType,
  fitAll,
  frameFromHint,
  frameOf,
  imageBox,
  minZoom,
  outputSize,
  withEdges,
  zoomFloor,
  zoomTo,
  type CropKind,
  type CropState,
  type FrameHint,
  type Size,
} from "@/lib/image-crop";

/** caixa da dica (frações da imagem) em frações da moldura, com o enquadramento dado */
function boxOnFrame(img: Size, kind: CropKind, state: CropState, box: FrameHint["box"]) {
  const frame = frameOf(kind);
  const s = coverScale(img, frame) * state.zoom;
  const left = frame.w / 2 + state.x - (img.w * s) / 2;
  const top = frame.h / 2 + state.y - (img.h * s) / 2;
  return {
    x0: (left + box.x * img.w * s) / frame.w,
    x1: (left + (box.x + box.w) * img.w * s) / frame.w,
    y0: (top + box.y * img.h * s) / frame.h,
    y1: (top + (box.y + box.h) * img.h * s) / frame.h,
  };
}

/** a caixa aparece em qualquer tela: dentro da área segura e, na logo, dentro do círculo */
function expectVisible(img: Size, kind: CropKind, state: CropState, box: FrameHint["box"]) {
  const b = boxOnFrame(img, kind, state, box);
  const safe = CROP_PRESETS[kind].safe ?? { w: 1, h: 1 };
  const eps = 1e-6;
  expect(b.x0).toBeGreaterThanOrEqual((1 - safe.w) / 2 - eps);
  expect(b.x1).toBeLessThanOrEqual((1 + safe.w) / 2 + eps);
  expect(b.y0).toBeGreaterThanOrEqual((1 - safe.h) / 2 - eps);
  expect(b.y1).toBeLessThanOrEqual((1 + safe.h) / 2 + eps);
  if (CROP_PRESETS[kind].round) {
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
      expect(Math.hypot(x - 0.5, y - 0.5)).toBeLessThanOrEqual(0.5 + eps);
    }
  }
}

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

  it("zoom fica entre a imagem inteira e o máximo (no círculo, inteira dentro dele)", () => {
    const img = { w: 2000, h: 1000 };
    expect(clampCrop(img, square, { zoom: 0.2, x: 0, y: 0 }).zoom).toBeCloseTo(0.5, 6);
    expect(clampCrop(img, square, { zoom: 0.2, x: 0, y: 0 }, true).zoom).toBeCloseTo(0.5 * Math.SQRT1_2, 6);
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

describe("diminuir e completar o fundo", () => {
  it("zoom mínimo: a imagem inteira cabe na moldura", () => {
    expect(minZoom({ w: 2000, h: 500 }, frameOf("square"))).toBeCloseTo(0.25, 6);
    expect(minZoom({ w: 1000, h: 1000 }, frameOf("square"))).toBe(1);
  });

  it("aceita zoom abaixo de 1; no eixo em que a imagem ficou menor ela anda só dentro da moldura", () => {
    const img = { w: 2000, h: 500 };
    const s = clampCrop(img, frameOf("square"), { zoom: 0.5, x: 30, y: 300 });
    expect(s.zoom).toBe(0.5);
    // foto com 500 de altura numa moldura de 1000: o centro anda no máximo 250
    expect(s.y).toBe(250);
    expect(clampCrop(img, frameOf("square"), { zoom: 0.01, x: 0, y: 0 }).zoom).toBeCloseTo(0.25, 6);
  });

  it("desenho com zoom 1 ocupa o arquivo todo; com zoom menor sobra faixa para completar", () => {
    const img = { w: 2000, h: 500 };
    const frame = frameOf("square");
    const out = { w: 512, h: 512 };
    const full = drawPlan(img, frame, { zoom: 1, x: 0, y: 0 }, out);
    expect(full).toMatchObject({ dx: 0, dy: 0, dw: 512, dh: 512 });
    const small = drawPlan(img, frame, { zoom: 0.25, x: 0, y: 0 }, out);
    expect(small.dw).toBeCloseTo(512, 6);
    expect(small.dh).toBeLessThan(512);
    expect(small.dy).toBeCloseTo((512 - small.dh) / 2, 6);
    expect(small).toMatchObject({ sx: 0, sy: 0, sw: 2000, sh: 500 });
  });
});

describe("enquadramento a partir da dica da IA", () => {
  const solid = (box: FrameHint["box"], text = false): FrameHint => ({ box, text, background: "solid", color: "#ffffff" });

  it("logo larga com texto: diminui e completa com a cor, sem cortar letras", () => {
    const img = { w: 3000, h: 500 };
    const { state, fill } = frameFromHint(img, "square", solid({ x: 0.05, y: 0.1, w: 0.9, h: 0.8 }, true));
    expect(state.zoom).toBeLessThan(1);
    expect(fill).toEqual({ kind: "color", color: "#ffffff" });
    const r = cropRect(img, frameOf("square"), state);
    expect(r.sx).toBeLessThanOrEqual(150);
    expect(r.sx + r.sw).toBeGreaterThanOrEqual(2850);
  });

  it("foto com o importante num canto: recorta em volta dele", () => {
    const img = { w: 4000, h: 3000 };
    const hint: FrameHint = { box: { x: 0.7, y: 0.4, w: 0.2, h: 0.2 }, text: false, background: "photo", color: null };
    const { state, fill } = frameFromHint(img, "banner", hint);
    expect(state.zoom).toBeGreaterThanOrEqual(1);
    // cobre a moldura; se o lojista afastar em "Ajustar", completa com a foto desfocada
    expect(fill).toEqual({ kind: "blur" });
    expectVisible(img, "banner", state, hint.box);
    const r = cropRect(img, frameOf("banner"), state);
    const cx = r.sx + r.sw / 2;
    const cy = r.sy + r.sh / 2;
    expect(cx).toBeGreaterThanOrEqual(2800);
    expect(cx).toBeLessThanOrEqual(3600);
    expect(cy).toBeGreaterThanOrEqual(1200);
    expect(cy).toBeLessThanOrEqual(1800);
    // a caixa inteira dentro do recorte
    expect(r.sx).toBeLessThanOrEqual(2800);
    expect(r.sx + r.sw).toBeGreaterThanOrEqual(3600);
  });

  it("sem dica: plano B mostra a imagem inteira", () => {
    const img = { w: 3000, h: 3000 };
    expect(frameFromHint(img, "wide", null)).toEqual(fitAll(img, "wide", null));
    expect(fitAll(img, "wide", null).fill).toEqual({ kind: "blur" });
    expect(fitAll(img, "square", null).fill).toEqual({ kind: "none" });
    expect(fitAll(img, "square", "#112233").fill).toEqual({ kind: "color", color: "#112233" });
    expect(fitAll(img, "wide", null).state.zoom).toBeCloseTo(minZoom(img, frameOf("wide")), 6);
  });

  it("texto no alto da capa: fica na faixa que o computador mostra", () => {
    const img = { w: 4000, h: 3000 };
    const box = { x: 0.1, y: 0.02, w: 0.8, h: 0.12 };
    const { state } = frameFromHint(img, "wide", { box, text: true, background: "photo", color: null });
    expectVisible(img, "wide", state, box);
  });

  it("texto na borda esquerda do banner: fica na área que aparece sempre", () => {
    const img = { w: 4000, h: 3000 };
    const box = { x: 0, y: 0.4, w: 0.25, h: 0.2 };
    const { state } = frameFromHint(img, "banner", { box, text: true, background: "photo", color: null });
    expectVisible(img, "banner", state, box);
  });

  it("parte importante na ponta de uma logo larga: fica dentro do círculo", () => {
    const img = { w: 3000, h: 500 };
    const box = { x: 0, y: 0.1, w: 0.45, h: 0.8 };
    const { state } = frameFromHint(img, "square", solid(box, true));
    expectVisible(img, "square", state, box);
  });

  it("o enquadramento sugerido abre igual em Ajustar (não passa do zoom mínimo)", () => {
    const img = { w: 4000, h: 3000 };
    const { state } = frameFromHint(img, "wide", { box: { x: 0.1, y: 0.02, w: 0.8, h: 0.12 }, text: true, background: "photo", color: null });
    const p = CROP_PRESETS.wide;
    expect(state.zoom).toBeGreaterThanOrEqual(zoomFloor(img, frameOf("wide"), p.round, p.safe) - 1e-9);
    expect(clampCrop(img, frameOf("wide"), state, p.round, p.safe)).toEqual(state);
  });

  it("plano B da logo larga: a imagem inteira dentro do círculo", () => {
    for (const img of [{ w: 3000, h: 500 }, { w: 2000, h: 1000 }]) {
      const { state } = fitAll(img, "square", null);
      expectVisible(img, "square", state, { x: 0, y: 0, w: 1, h: 1 });
    }
  });

  it("fundo: cor quando há; logo sem cor (transparente) fica transparente; foto desfoca", () => {
    const img = { w: 3000, h: 500 };
    const box = { x: 0.05, y: 0.1, w: 0.9, h: 0.8 };
    expect(frameFromHint(img, "square", { box, text: true, background: "solid", color: null }).fill).toEqual({ kind: "none" });
    expect(frameFromHint(img, "square", { box, text: true, background: "photo", color: null }).fill).toEqual({ kind: "blur" });
    expect(frameFromHint(img, "wide", { box, text: true, background: "solid", color: null }).fill).toEqual({ kind: "blur" });
    // cobrindo a moldura (zoom ≥ 1) a capa ainda leva o fundo que precisaria ao afastar
    const photo = frameFromHint({ w: 4000, h: 3000 }, "wide", { box: { x: 0.4, y: 0.45, w: 0.2, h: 0.1 }, text: false, background: "photo", color: null });
    expect(photo.state.zoom).toBeGreaterThanOrEqual(1);
    expect(photo.fill).toEqual({ kind: "blur" });
  });

  it("bordas transparentes vencem a cor que a IA disse", () => {
    const hint: FrameHint = { box: { x: 0, y: 0, w: 1, h: 1 }, text: true, background: "solid", color: "#000000" };
    expect(withEdges(hint, true)).toEqual({ ...hint, color: null });
    expect(withEdges({ ...hint, background: "photo" }, true)).toEqual({ ...hint, color: null });
    expect(withEdges(hint, false)).toBe(hint);
    expect(withEdges(null, true)).toBeNull();
  });

  it("imagem pequena não é ampliada no arquivo final", () => {
    const img = { w: 200, h: 80 };
    const { state } = frameFromHint(img, "square", solid({ x: 0, y: 0, w: 1, h: 1 }, true));
    const plan = drawPlan(img, frameOf("square"), state, { w: 512, h: 512 });
    expect(plan.dw).toBeLessThanOrEqual(512);
  });
});

describe("cor das bordas e limpeza da dica", () => {
  const pixels = (w: number, h: number, at: (x: number, y: number) => [number, number, number, number]) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(at(x, y), (y * w + x) * 4);
    return d;
  };

  it("bordas lisas dão a cor; bordas variadas ou transparentes, nada", () => {
    expect(edgeColor(pixels(20, 10, () => [255, 255, 255, 255]), 20, 10)).toBe("#ffffff");
    expect(edgeColor(pixels(20, 10, (x) => (x < 10 ? [0, 0, 0, 255] : [255, 255, 255, 255])), 20, 10)).toBeNull();
    expect(edgeColor(pixels(20, 10, () => [255, 0, 0, 0]), 20, 10)).toBeNull();
  });

  it("reconhece bordas transparentes", () => {
    expect(edgeTransparent(pixels(20, 10, () => [255, 0, 0, 0]), 20, 10)).toBe(true);
    expect(edgeTransparent(pixels(20, 10, () => [255, 255, 255, 255]), 20, 10)).toBe(false);
    expect(edgeTransparent(pixels(20, 10, (x, y) => (x === 0 || y === 0 || x === 19 || y === 9 ? [0, 0, 0, 0] : [0, 0, 0, 255])), 20, 10)).toBe(true);
  });

  it("dica absurda vira nada; cor inválida some e o resto fica", () => {
    expect(cleanHint({ box: { x: -1, y: 0.5, w: 3, h: 0 }, text: false, background: "photo", color: null })).toBeNull();
    expect(cleanHint("oi")).toBeNull();
    const h = cleanHint({ box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, text: true, background: "solid", color: "red" });
    expect(h).toEqual({ box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, text: true, background: "solid", color: null });
    // caixa que passa da borda é cortada na borda
    expect(cleanHint({ box: { x: 0.8, y: 0, w: 0.5, h: 1 }, text: false, background: "photo", color: "#AABBCC" })).toEqual({
      box: { x: 0.8, y: 0, w: 0.2, h: 1 },
      text: false,
      background: "photo",
      color: "#aabbcc",
    });
  });
});

describe("foto do produto", () => {
  it("tem moldura quadrada sem a guia redonda da logo e sai em 1080×1080", () => {
    expect(CROP_PRESETS.product.aspect).toBe(1);
    expect(CROP_PRESETS.product.round).toBe(false);
    expect(CROP_PRESETS.product.out).toEqual({ w: 1080, h: 1080 });
  });
  it("sem dica da IA, mostra a foto inteira e completa o fundo com a própria foto borrada", () => {
    const { fill } = fitAll({ w: 900, h: 1600 }, "product", null);
    expect(fill).toEqual({ kind: "blur" });
  });
});
