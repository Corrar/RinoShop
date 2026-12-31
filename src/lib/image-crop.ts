/**
 * Contas do recorte de imagem (logo, capa, banner) feito no navegador antes do envio.
 * Tudo em unidades da moldura: ela tem sempre 1000 de largura; a tela converte para pixels.
 * Sem DOM aqui, para dar para testar.
 */

export type Size = { w: number; h: number };
/** zoom 1 = a foto cobre a moldura no limite; x,y = quanto o centro da foto saiu do centro da moldura */
export type CropState = { zoom: number; x: number; y: number };
export type CropKind = "square" | "wide" | "banner" | "product";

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
  // foto do banner na categoria: só a parte direita (promo-banner.tsx). No topo do Início ela aparece quase inteira (home/cover-art.tsx)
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
  // produto: miniatura quadrada no cardápio e na busca; aberto, aparece inteiro (sem guia redonda)
  product: { aspect: 1, out: { w: 1080, h: 1080 }, round: false },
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

/** parte da moldura que aparece em qualquer tela (largura e altura, frações da moldura) */
export type Safe = { w: number; h: number };

/**
 * Menor zoom aceito: a imagem inteira, que dá para ver em qualquer tela — dentro da área
 * segura (capa e banner) e, na moldura redonda, dentro do círculo.
 */
export function zoomFloor(img: Size, frame: Size, round = false, safe?: Safe): number {
  let floor = minZoom(img, frame) * (round ? Math.SQRT1_2 : 1);
  if (safe) floor = Math.min(floor, Math.min((safe.w * frame.w) / img.w, (safe.h * frame.h) / img.h) / coverScale(img, frame));
  return floor;
}

/**
 * Segura o zoom entre "a imagem inteira aparece" e o máximo, e o arrasto: com a foto maior que
 * a moldura ela nunca deixa faixa vazia; no eixo em que ficou menor, anda só dentro da moldura
 * (a faixa que sobra é completada com cor ou foto desfocada).
 */
export function clampCrop(img: Size, frame: Size, state: CropState, round = false, safe?: Safe): CropState {
  const floor = zoomFloor(img, frame, round, safe);
  const zoom = Math.min(MAX_ZOOM, Math.max(floor, Number.isFinite(state.zoom) ? state.zoom : 1));
  const s = coverScale(img, frame) * zoom;
  const maxX = Math.abs(img.w * s - frame.w) / 2;
  const maxY = Math.abs(img.h * s - frame.h) / 2;
  const hold = (v: number, max: number) => (Math.min(max, Math.max(-max, Number.isFinite(v) ? v : 0)) || 0);
  return { zoom, x: hold(state.x, maxX), y: hold(state.y, maxY) };
}

/** muda o zoom mantendo no centro da moldura o mesmo ponto da foto */
export function zoomTo(img: Size, frame: Size, state: CropState, zoom: number, round = false, safe?: Safe): CropState {
  const next = Math.min(MAX_ZOOM, Math.max(zoomFloor(img, frame, round, safe), zoom));
  const k = next / state.zoom;
  return clampCrop(img, frame, { zoom: next, x: state.x * k, y: state.y * k }, round, safe);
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

/** plano B: a imagem inteira, centrada, completando em volta (na logo, inteira dentro do círculo) */
export function fitAll(img: Size, kind: CropKind, color: string | null): { state: CropState; fill: Fill } {
  const preset = CROP_PRESETS[kind];
  const frame = frameOf(kind);
  // no círculo, a diagonal da imagem tem de caber no diâmetro
  const zoom = preset.round ? frame.w / Math.hypot(img.w, img.h) / coverScale(img, frame) : minZoom(img, frame);
  const state = clampCrop(img, frame, { zoom, x: 0, y: 0 }, preset.round, preset.safe);
  const fill: Fill = color ? { kind: "color", color } : kind === "square" ? { kind: "none" } : { kind: "blur" };
  return { state, fill };
}

/**
 * Fundo para completar a faixa vazia. Vale também quando a foto cobre a moldura: é o que entra
 * se o lojista afastar em "Ajustar" (o desenho só completa quando sobra faixa).
 */
function fillFor(kind: CropKind, hint: FrameHint): Fill {
  if (hint.background === "solid" && hint.color) return { kind: "color", color: hint.color };
  // logo de fundo liso sem cor = fundo transparente: continua transparente
  if (kind === "square" && hint.background === "solid") return { kind: "none" };
  return { kind: "blur" };
}

/** quando as bordas da imagem são transparentes, o fundo é transparente, diga a IA o que disser */
export function withEdges(hint: FrameHint | null, transparent: boolean): FrameHint | null {
  if (!hint || !transparent) return hint;
  return { ...hint, background: "solid", color: null };
}

/**
 * Da dica da IA ao enquadramento: a parte importante (com uma folga) tem de ficar na área que
 * aparece em qualquer tela — no círculo, para a logo. Recorta em volta dela sem ampliar a foto
 * além da resolução; se ela estiver perto da borda ou não couber, afasta e completa o fundo.
 */
export function frameFromHint(img: Size, kind: CropKind, hint: FrameHint | null): { state: CropState; fill: Fill } {
  if (!hint) return fitAll(img, kind, null);
  const preset = CROP_PRESETS[kind];
  const frame = frameOf(kind);
  const cover = coverScale(img, frame);
  const safe = preset.safe;
  const floor = zoomFloor(img, frame, preset.round, safe);

  // caixa em pixels da imagem, com 8% de folga de cada lado (sem sair da imagem)
  const mx = hint.box.w * 0.08;
  const my = hint.box.h * 0.08;
  const bx0 = Math.max(0, hint.box.x - mx) * img.w;
  const by0 = Math.max(0, hint.box.y - my) * img.h;
  const bx1 = Math.min(1, hint.box.x + hint.box.w + mx) * img.w;
  const by1 = Math.min(1, hint.box.y + hint.box.h + my) * img.h;

  const safeW = (safe?.w ?? 1) * frame.w;
  const safeH = (safe?.h ?? 1) * frame.h;
  // maior escala em que a caixa cabe: no retângulo seguro, e no círculo quando a moldura é redonda
  let scale = Math.min(safeW / (bx1 - bx0), safeH / (by1 - by0));
  if (preset.round) scale = Math.min(scale, frame.w / Math.hypot(bx1 - bx0, by1 - by0));
  const ideal = scale / cover;
  // não aproxima a ponto de o arquivo final ficar maior que a foto (ampliaria e borraria)
  const sharp = Math.max(1, frame.w / (cover * preset.out.w));
  const start = ideal >= 1 ? Math.min(ideal, MAX_ZOOM, sharp) : Math.max(floor, ideal);

  // perto da borda, a foto não pode andar o bastante para a caixa ficar no meio: afasta aos
  // poucos até ela caber; no zoom mínimo a imagem inteira aparece, então sempre cabe
  let state: CropState | null = null;
  for (let zoom = start; !state; zoom = Math.max(floor, zoom * 0.97)) {
    const pos = place(img, frame, cover * zoom, [bx0, by0, bx1, by1], safeW, safeH, preset.round);
    if (pos) state = clampCrop(img, frame, { ...pos, zoom }, preset.round, safe);
    else if (zoom <= floor) state = clampCrop(img, frame, { zoom: floor, x: 0, y: 0 }, preset.round, safe);
  }
  return { state, fill: fillFor(kind, hint) };
}

/**
 * Posição em que a caixa fica inteira na área segura (e no círculo), o mais perto possível do
 * centro, respeitando o arrasto permitido; nada quando não há.
 */
function place(
  img: Size,
  frame: Size,
  s: number,
  [bx0, by0, bx1, by1]: number[],
  safeW: number,
  safeH: number,
  round: boolean,
): Omit<CropState, "zoom"> | null {
  const eps = 1e-6;
  // por eixo: onde a borda da foto (L) pode ficar; devolve L e a posição da caixa na moldura
  const axis = (F: number, S: number, I: number, b0: number, b1: number) => {
    const lo = Math.max(Math.min(0, F - I), (F - S) / 2 - b0 * s);
    const hi = Math.min(Math.max(0, F - I), (F + S) / 2 - b1 * s);
    if (lo > hi + eps) return null;
    const L = Math.min(hi, Math.max(lo, F / 2 - ((b0 + b1) / 2) * s));
    return { L, a: L + b0 * s, b: L + b1 * s };
  };
  const ax = axis(frame.w, safeW, img.w * s, bx0, bx1);
  const ay = axis(frame.h, safeH, img.h * s, by0, by1);
  if (!ax || !ay) return null;
  if (round) {
    const r = frame.w / 2 + eps;
    const far = Math.hypot(Math.max(frame.w / 2 - ax.a, ax.b - frame.w / 2), Math.max(frame.h / 2 - ay.a, ay.b - frame.h / 2));
    if (far > r) return null;
  }
  return { x: ax.L - frame.w / 2 + (img.w * s) / 2, y: ay.L - frame.h / 2 + (img.h * s) / 2 };
}

/** bordas quase todas transparentes (logo em PNG sem fundo) */
export function edgeTransparent(data: Uint8ClampedArray, w: number, h: number): boolean {
  if (w < 1 || h < 1 || data.length < w * h * 4) return false;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y !== 0 && y !== h - 1 && x !== 0 && x !== w - 1) continue;
      sum += data[(y * w + x) * 4 + 3];
      n++;
    }
  }
  return sum / n < 128;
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
