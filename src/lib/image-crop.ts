/**
 * Contas do recorte de imagem (logo, capa, banner) feito no navegador antes do envio.
 * Tudo em unidades da moldura: ela tem sempre 1000 de largura; a tela converte para pixels.
 * Sem DOM aqui, para dar para testar.
 */

export type Size = { w: number; h: number };
/** zoom 1 = a foto cobre a moldura no limite; x,y = quanto o centro da foto saiu do centro da moldura */
export type CropState = { zoom: number; x: number; y: number };
export type CropKind = "square" | "wide" | "banner";

export const MAX_ZOOM = 4;
const FRAME_W = 1000;

/**
 * Área que aparece em qualquer tela, como fração da moldura (centralizada). A imagem é mostrada
 * com "cobrir" (object-cover) em caixas de formatos diferentes no celular e no computador; fora
 * desta área ela pode ser cortada em alguma delas.
 */
export type SafeArea = { w: number; h: number; label: string };

/** proporção (largura/altura) da caixa em que a imagem aparece, nas telas mais diferentes */
export const DISPLAY_RATIOS = {
  // capa da loja: celular ≈ 390×168; computador ≈ 1152×240 (store-header.tsx)
  cover: { phone: 390 / 168, desktop: 1152 / 240 },
  // foto do banner no carrossel: só a parte direita do banner (promo-banner.tsx, hero-carousel.tsx)
  banner: { phone: 183 / 172, desktop: 306 / 212 },
};

/** formato da moldura e tamanho do arquivo final, por lugar onde a imagem aparece */
export const CROP_PRESETS: Record<CropKind, { aspect: number; out: Size; round: boolean; safe?: SafeArea }> = {
  // logo: aparece em círculo no app, então a moldura mostra a guia redonda
  square: { aspect: 1, out: { w: 512, h: 512 }, round: true },
  // capa da loja: a moldura é a do celular; no computador só a faixa do meio aparece
  wide: {
    aspect: 16 / 7,
    out: { w: 1600, h: 700 },
    round: false,
    safe: { w: 1, h: (16 / 7) / DISPLAY_RATIOS.cover.desktop, label: "No computador aparece só esta faixa" },
  },
  // banner: a foto ocupa a parte direita do banner, num espaço quase quadrado
  banner: {
    aspect: 4 / 3,
    out: { w: 1200, h: 900 },
    round: false,
    safe: {
      w: DISPLAY_RATIOS.banner.phone / (4 / 3),
      h: Math.min(1, (4 / 3) / DISPLAY_RATIOS.banner.desktop),
      label: "Aparece sempre",
    },
  },
};

export function frameOf(kind: CropKind): Size {
  return { w: FRAME_W, h: FRAME_W / CROP_PRESETS[kind].aspect };
}

/** escala em que a foto cobre a moldura inteira, encostando no lado mais justo */
export function coverScale(img: Size, frame: Size): number {
  return Math.max(frame.w / img.w, frame.h / img.h);
}

/** zoom em que a imagem inteira cabe na moldura (abaixo de 1 sobra faixa, que é completada) */
export function minZoom(img: Size, frame: Size): number {
  return Math.min(frame.w / img.w, frame.h / img.h) / coverScale(img, frame);
}

/** menor zoom aceito: a imagem inteira; na moldura redonda, inteira dentro do círculo */
export function zoomFloor(img: Size, frame: Size, round = false): number {
  return minZoom(img, frame) * (round ? Math.SQRT1_2 : 1);
}

/**
 * Segura o zoom entre "a imagem inteira cabe" e o máximo, e o arrasto dentro da foto.
 * Com zoom 1 ou mais nunca sobra faixa vazia; abaixo de 1, no eixo em que a imagem ficou menor
 * que a moldura ela fica centrada (a faixa que sobra é completada com cor ou foto desfocada).
 */
export function clampCrop(img: Size, frame: Size, state: CropState, round = false): CropState {
  const floor = zoomFloor(img, frame, round);
  const zoom = Math.min(MAX_ZOOM, Math.max(floor, Number.isFinite(state.zoom) ? state.zoom : 1));
  const s = coverScale(img, frame) * zoom;
  const maxX = Math.max(0, (img.w * s - frame.w) / 2);
  const maxY = Math.max(0, (img.h * s - frame.h) / 2);
  const hold = (v: number, max: number) => (Math.min(max, Math.max(-max, Number.isFinite(v) ? v : 0)) || 0);
  return { zoom, x: hold(state.x, maxX), y: hold(state.y, maxY) };
}

/** muda o zoom mantendo no centro da moldura o mesmo ponto da foto */
export function zoomTo(img: Size, frame: Size, state: CropState, zoom: number, round = false): CropState {
  const next = Math.min(MAX_ZOOM, Math.max(zoomFloor(img, frame, round), zoom));
  const k = next / state.zoom;
  return clampCrop(img, frame, { zoom: next, x: state.x * k, y: state.y * k }, round);
}

/** posição da foto na tela, em % da moldura (largura e canto superior esquerdo) */
export function imageBox(img: Size, frame: Size, state: CropState): { width: number; left: number; top: number } {
  const s = coverScale(img, frame) * state.zoom;
  return {
    width: ((img.w * s) / frame.w) * 100,
    left: ((frame.w / 2 + state.x - (img.w * s) / 2) / frame.w) * 100,
    top: ((frame.h / 2 + state.y - (img.h * s) / 2) / frame.h) * 100,
  };
}

/** área da foto original (em pixels dela) que está dentro da moldura */
export function cropRect(img: Size, frame: Size, state: CropState): { sx: number; sy: number; sw: number; sh: number } {
  const s = coverScale(img, frame) * state.zoom;
  const sw = frame.w / s;
  const sh = frame.h / s;
  return { sx: (img.w - sw) / 2 - state.x / s, sy: (img.h - sh) / 2 - state.y / s, sw, sh };
}

/** tamanho do arquivo final: o do lugar, sem ampliar foto pequena */
export function outputSize(rect: { sw: number; sh: number }, target: Size): Size {
  const k = Math.min(1, rect.sw / target.w);
  return { w: Math.max(1, Math.round(target.w * k)), h: Math.max(1, Math.round(target.h * k)) };
}

/** navegador que não gera WebP (Safari, no iPhone e no Mac): JPEG para foto, PNG para o resto (logo com fundo transparente) */
export function fallbackType(sourceType: string): "image/jpeg" | "image/png" {
  return sourceType === "image/jpeg" ? "image/jpeg" : "image/png";
}

/* --------------------------- desenho no arquivo final --------------------------- */

/**
 * Parte da foto que entra no arquivo e onde ela cai nele. Com zoom 1 ou mais ocupa tudo; abaixo
 * disso sobra borda (dx/dy), que quem desenha completa antes.
 */
export function drawPlan(
  img: Size,
  frame: Size,
  state: CropState,
  out: Size,
): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number } {
  const s = coverScale(img, frame) * state.zoom;
  const left = frame.w / 2 + state.x - (img.w * s) / 2;
  const top = frame.h / 2 + state.y - (img.h * s) / 2;
  // pedaço da moldura coberto pela foto
  const x0 = Math.max(0, left);
  const y0 = Math.max(0, top);
  const x1 = Math.min(frame.w, left + img.w * s);
  const y1 = Math.min(frame.h, top + img.h * s);
  const kx = out.w / frame.w;
  const ky = out.h / frame.h;
  return {
    sx: (x0 - left) / s,
    sy: (y0 - top) / s,
    sw: (x1 - x0) / s,
    sh: (y1 - y0) / s,
    dx: x0 * kx,
    dy: y0 * ky,
    dw: (x1 - x0) * kx,
    dh: (y1 - y0) * ky,
  };
}

/* ----------------------------- sugestão automática ----------------------------- */

/** o que a IA diz da imagem: caixa da parte que não pode ser cortada (frações 0–1) e o fundo */
export type FrameHint = {
  box: { x: number; y: number; w: number; h: number };
  text: boolean;
  background: "solid" | "photo";
  color: string | null;
};

/** como completar a faixa que sobra quando a imagem fica menor que a moldura */
export type Fill = { kind: "color"; color: string } | { kind: "blur" } | { kind: "none" };

const HEX = /^#[0-9a-f]{6}$/i;
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

/** confere e limita a resposta da IA; o que não fizer sentido vira nada (o app usa o plano B) */
export function cleanHint(raw: unknown): FrameHint | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const b = (o.box ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
  let [x, y, w, h] = [num(b.x), num(b.y), num(b.w), num(b.h)];
  if ([x, y, w, h].some(Number.isNaN)) return null;
  // caixa que começa fora da imagem é trazida para dentro; a que passa da borda é cortada nela
  const x0 = Math.min(1, Math.max(0, x));
  const y0 = Math.min(1, Math.max(0, y));
  w = Math.min(x + w, 1) - x0;
  h = Math.min(y + h, 1) - y0;
  [x, y] = [x0, y0];
  if (!(w >= 0.02 && h >= 0.02)) return null;
  const color = typeof o.color === "string" && HEX.test(o.color.trim()) ? o.color.trim().toLowerCase() : null;
  return {
    box: { x: r4(x), y: r4(y), w: r4(w), h: r4(h) },
    text: o.text === true,
    background: o.background === "solid" ? "solid" : "photo",
    color,
  };
}

/** plano B: a imagem inteira, centrada, completando em volta (nunca corta nada) */
export function fitAll(img: Size, kind: CropKind, color: string | null): { state: CropState; fill: Fill } {
  const frame = frameOf(kind);
  const round = CROP_PRESETS[kind].round;
  const state = clampCrop(img, frame, { zoom: minZoom(img, frame), x: 0, y: 0 }, round);
  const fill: Fill = color ? { kind: "color", color } : kind === "square" ? { kind: "none" } : { kind: "blur" };
  return { state, fill };
}

/**
 * Da dica da IA ao enquadramento: a parte importante (com uma folga) tem de caber na área que
 * aparece em qualquer tela — no círculo, para a logo. Se couber recortando, recorta em volta dela
 * sem ampliar a foto além da resolução; se não couber, diminui e completa o fundo.
 */
export function frameFromHint(img: Size, kind: CropKind, hint: FrameHint | null): { state: CropState; fill: Fill } {
  if (!hint) return fitAll(img, kind, null);
  const preset = CROP_PRESETS[kind];
  const frame = frameOf(kind);
  const cover = coverScale(img, frame);

  // caixa em pixels da imagem, com 8% de folga de cada lado (sem sair da imagem)
  const mx = hint.box.w * 0.08;
  const my = hint.box.h * 0.08;
  const bx0 = Math.max(0, hint.box.x - mx) * img.w;
  const by0 = Math.max(0, hint.box.y - my) * img.h;
  const bx1 = Math.min(1, hint.box.x + hint.box.w + mx) * img.w;
  const by1 = Math.min(1, hint.box.y + hint.box.h + my) * img.h;
  const bw = bx1 - bx0;
  const bh = by1 - by0;

  const safeW = (preset.safe?.w ?? 1) * frame.w;
  const safeH = (preset.safe?.h ?? 1) * frame.h;
  // maior escala em que a caixa cabe: no retângulo seguro, e no círculo quando a moldura é redonda
  let scale = Math.min(safeW / bw, safeH / bh);
  if (preset.round) scale = Math.min(scale, frame.w / Math.hypot(bw, bh));
  const ideal = scale / cover;
  // não aproxima a ponto de o arquivo final ficar maior que a foto (ampliaria e borraria)
  const sharp = Math.max(1, frame.w / (cover * preset.out.w));
  const zoom = ideal >= 1 ? Math.min(ideal, MAX_ZOOM, sharp) : Math.max(zoomFloor(img, frame, preset.round), ideal);

  const s = cover * zoom;
  const cx = (bx0 + bx1) / 2;
  const cy = (by0 + by1) / 2;
  const state = clampCrop(img, frame, { zoom, x: -(cx - img.w / 2) * s, y: -(cy - img.h / 2) * s }, preset.round);

  let fill: Fill = { kind: "none" };
  if (state.zoom < 1) {
    if (hint.background === "solid" && hint.color) fill = { kind: "color", color: hint.color };
    else fill = { kind: "blur" };
  }
  return { state, fill };
}

/** cor média das bordas (1 px); nada quando variam demais ou são quase todas transparentes */
export function edgeColor(data: Uint8ClampedArray, w: number, h: number): string | null {
  if (w < 1 || h < 1 || data.length < w * h * 4) return null;
  const sum = [0, 0, 0, 0];
  const sq = [0, 0, 0];
  let n = 0;
  const take = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 4; c++) sum[c] += data[i + c];
    for (let c = 0; c < 3; c++) sq[c] += data[i + c] * data[i + c];
    n++;
  };
  for (let x = 0; x < w; x++) {
    take(x, 0);
    if (h > 1) take(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    take(0, y);
    if (w > 1) take(w - 1, y);
  }
  if (sum[3] / n < 128) return null;
  const mean = sum.slice(0, 3).map((v) => v / n);
  const spread = mean.map((m, c) => Math.sqrt(Math.max(0, sq[c] / n - m * m)));
  if (spread.some((d) => d > 40)) return null;
  return "#" + mean.map((m) => Math.round(m).toString(16).padStart(2, "0")).join("");
}
