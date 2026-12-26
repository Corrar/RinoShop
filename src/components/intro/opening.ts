import { WORDMARK_BODY_PATH, WORDMARK_TAG_PATH, WORDMARK_TAG_PIVOT } from "@/components/brand/wordmark-path";

/*
 * Medidas da abertura no celular (phone-splash). O primeiro quadro é a etiqueta grande no centro:
 * a mesma imagem que o Android mostra enquanto abre o app (o ícone) e que o iPhone mostra
 * (public/splash, gerado por scripts/gen-apple-splash.mjs, que lê TAG_START_W daqui).
 */

/** largura do logotipo pronto (px) */
export const LOGO_W = 252;
/** largura da etiqueta no primeiro quadro (px) */
export const TAG_START_W = 108;

const VIEW = { w: 373, h: 95.3 };
/** caixa da etiqueta no desenho do logotipo */
export const TAG = { x: 77, y: 0, w: 38.8, h: 35.6 };
/** meio do corpo da etiqueta (sem a ponta): é em volta dele que ela gira, encolhe e abre */
const BODY = { x: 98.2, y: 17.8 };

/** px por unidade do desenho: no logotipo pronto e na etiqueta grande */
const u = LOGO_W / VIEW.w;
const U = TAG_START_W / TAG.w;
const px = (n: number) => `${Math.round(n * 100) / 100}px`;

export const LOGO = { w: LOGO_W, h: VIEW.h * u };

/** a etiqueta é desenhada grande (nítida nos dois tamanhos) e encolhe até o lugar do pingo */
export const TAG_BOX = (() => {
  const origin = { x: (BODY.x - TAG.x) * U, y: (BODY.y - TAG.y) * U };
  /** o furo, por onde ela balança */
  const hole = { x: (WORDMARK_TAG_PIVOT.x - TAG.x) * U, y: (WORDMARK_TAG_PIVOT.y - TAG.y) * U };
  const w = TAG_START_W;
  const h = TAG.h * U;
  /** meio do corpo no logotipo pronto */
  const at = { x: BODY.x * u, y: BODY.y * u };
  const left = at.x - origin.x;
  const top = at.y - origin.y;
  return {
    w,
    h,
    left,
    top,
    origin,
    hole,
    at,
    scale: u / U,
    /** quanto andar para o meio da etiqueta grande ficar no meio da tela (primeiro quadro) */
    from: { x: LOGO.w / 2 - (left + w / 2), y: LOGO.h / 2 - (top + h / 2) },
    /** quanto andar para o meio do corpo ficar no meio da tela (a vitrine que se abre na saída) */
    open: { x: LOGO.w / 2 - at.x, y: LOGO.h / 2 - at.y },
  };
})();

/** só o contorno da etiqueta, sem o furo: a janela por onde o app aparece */
export const WINDOW_PATH = WORDMARK_TAG_PATH.slice(0, WORDMARK_TAG_PATH.indexOf("Z") + 1);

/**
 * Parede vermelha em volta da janela, na saída. Só a moldura junto da etiqueta tem recorte; o resto
 * são quatro blocos lisos que passam 1 unidade por baixo dela, para não abrir fresta.
 */
const FRAME = { x0: 71, y0: -6, x1: 122, y1: 42 };
const FAR = { x0: -560, y0: -560, x1: 760, y1: 760 };
export const FRAME_PATH = `M${FRAME.x0} ${FRAME.y0}H${FRAME.x1}V${FRAME.y1}H${FRAME.x0}Z${WINDOW_PATH}`;
export const WALL = [
  { x0: FAR.x0, y0: FAR.y0, x1: FAR.x1, y1: FRAME.y0 + 1 },
  { x0: FAR.x0, y0: FRAME.y1 - 1, x1: FAR.x1, y1: FAR.y1 },
  { x0: FAR.x0, y0: FRAME.y0, x1: FRAME.x0 + 1, y1: FRAME.y1 },
  { x0: FRAME.x1 - 1, y0: FRAME.y0, x1: FAR.x1, y1: FRAME.y1 },
].map((b) => ({ left: (b.x0 - TAG.x) * U, top: (b.y0 - TAG.y) * U, width: (b.x1 - b.x0) * U, height: (b.y1 - b.y0) * U }));

export const openingVars = {
  "--logo-w": px(LOGO.w),
  "--logo-h": px(LOGO.h),
  "--tag-dx": px(TAG_BOX.from.x),
  "--tag-dy": px(TAG_BOX.from.y),
  "--open-dx": px(TAG_BOX.open.x),
  "--open-dy": px(TAG_BOX.open.y),
  "--tag-s": TAG_BOX.scale.toFixed(4),
};

/** Letras separadas para subirem uma por uma, do "i" para fora ("far" = distância dele): "tr" é uma ligadura (uma peça só); "v" e "i" se encostam no desenho */
const parts = WORDMARK_BODY_PATH.split(/(?=M)/);
const V = "M80.7 37.1L55.1 93.5L26.1 93.5L0 36L28 36L40.9 70.3L54.2 36L80.7 36Z";
const I = "M106.1 93.5L80.7 93.5L80.7 34.8L93.4 37.4L106.1 34.8Z";
export const LETTERS = [
  { id: "v", far: 1, x: 0, w: 80.8, d: V },
  { id: "i", far: 0, x: 80.6, w: 25.6, d: I },
  { id: "tr", far: 1, x: 106.4, w: 109, d: parts[0] + parts[4] },
  { id: "a1", far: 2, x: 214.6, w: 79.3, d: parts[1] + parts[5] },
  { id: "a2", far: 3, x: 293.8, w: 79.2, d: parts[2] + parts[6] },
].map((l) => ({ ...l, left: l.x * u, width: l.w * u }));
/** faixa vertical das letras: folga em cima para o pulinho e o corte logo abaixo da linha de base */
export const LETTER_Y = { y: 12, h: 84, top: 12 * u, height: 84 * u };

/** Ritmo da abertura: 1 = o original; maior = mais devagar (igual ao --ritmo de globals.css) */
export const PACE = 1.3;
/** Tela vermelha até a etiqueta parar de balançar; a saída; e quando a vitrine chega à barra do sistema */
export const OPENING_MS = { splash: 1270 * PACE, out: 1040 * PACE, bar: 660 * PACE };

/** Quando a tela vermelha some sozinha se o JavaScript não chegar (os mesmos tempos de globals.css) */
export const CSS_GONE_MS = { phone: 4500, desk: 5500 };
export const openingGone = (elapsed: number | null | undefined, desk: boolean) =>
  typeof elapsed === "number" && elapsed >= (desk ? CSS_GONE_MS.desk : CSS_GONE_MS.phone);

/**
 * Quanto falta da abertura. Conta do que já passou na tela (não de quando o JavaScript chegou):
 * num celular lento a tela vermelha não fica parada esperando mais.
 */
export function openingLeft(total: number, elapsed: number | null | undefined): number {
  return typeof elapsed === "number" && elapsed > 0 ? Math.max(0, total - elapsed) : total;
}
