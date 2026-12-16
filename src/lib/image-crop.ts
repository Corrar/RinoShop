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

/** formato da moldura e tamanho do arquivo final, por lugar onde a imagem aparece */
export const CROP_PRESETS: Record<CropKind, { aspect: number; out: Size; round: boolean }> = {
  // logo: aparece em círculo no app, então a moldura mostra a guia redonda
  square: { aspect: 1, out: { w: 512, h: 512 }, round: true },
  // capa da loja
  wide: { aspect: 16 / 7, out: { w: 1600, h: 700 }, round: false },
  // banner dos destaques pagos
  banner: { aspect: 21 / 8, out: { w: 1680, h: 640 }, round: false },
};

export function frameOf(kind: CropKind): Size {
  return { w: FRAME_W, h: FRAME_W / CROP_PRESETS[kind].aspect };
}

/** escala em que a foto cobre a moldura inteira, encostando no lado mais justo */
export function coverScale(img: Size, frame: Size): number {
  return Math.max(frame.w / img.w, frame.h / img.h);
}

/** segura o zoom entre 1 e o máximo, e o arrasto dentro da foto (nunca sobra faixa vazia) */
export function clampCrop(img: Size, frame: Size, state: CropState): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, Number.isFinite(state.zoom) ? state.zoom : 1));
  const s = coverScale(img, frame) * zoom;
  const maxX = Math.max(0, (img.w * s - frame.w) / 2);
  const maxY = Math.max(0, (img.h * s - frame.h) / 2);
  const hold = (v: number, max: number) => (Math.min(max, Math.max(-max, Number.isFinite(v) ? v : 0)) || 0);
  return { zoom, x: hold(state.x, maxX), y: hold(state.y, maxY) };
}

/** muda o zoom mantendo no centro da moldura o mesmo ponto da foto */
export function zoomTo(img: Size, frame: Size, state: CropState, zoom: number): CropState {
  const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const k = next / state.zoom;
  return clampCrop(img, frame, { zoom: next, x: state.x * k, y: state.y * k });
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

/** navegador que não gera WebP (Safari antigo): JPEG para foto, PNG para o resto (logo com fundo transparente) */
export function fallbackType(sourceType: string): "image/jpeg" | "image/png" {
  return sourceType === "image/jpeg" ? "image/jpeg" : "image/png";
}
