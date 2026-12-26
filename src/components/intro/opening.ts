import { WORDMARK_BODY_PATH, WORDMARK_TAG_PIVOT } from "@/components/brand/wordmark-path";

/*
 * Medidas da abertura no celular (phone-splash). O primeiro quadro é a etiqueta grande no centro:
 * a mesma imagem que o Android mostra enquanto abre o app (o ícone) e que o iPhone mostra
 * (public/splash, gerado por scripts/gen-apple-splash.mjs, que lê TAG_START_W daqui).
 */

/** largura do logotipo pronto (px) */
export const LOGO_W = 216;
/** largura da etiqueta no primeiro quadro (px) */
export const TAG_START_W = 108;

const VIEW = { w: 373, h: 95.3 };
/** caixa da etiqueta no desenho do logotipo */
export const TAG = { x: 77, y: 0, w: 38.8, h: 35.6 };

/** px por unidade do desenho: no logotipo pronto e na etiqueta grande */
const u = LOGO_W / VIEW.w;
const U = TAG_START_W / TAG.w;
const px = (n: number) => `${Math.round(n * 100) / 100}px`;

export const LOGO = { w: LOGO_W, h: VIEW.h * u };
/** centro do furo no logotipo pronto */
export const HOLE = { x: WORDMARK_TAG_PIVOT.x * u, y: WORDMARK_TAG_PIVOT.y * u, r: 4 * u };
/** onde o furo fica em relação ao centro da tela (o app aparece por ele) */
export const HOLE_FROM_CENTER = { x: HOLE.x - LOGO.w / 2, y: HOLE.y - LOGO.h / 2 };

/** a etiqueta nasce grande (nítida nos dois tamanhos) e encolhe até o lugar do pingo, em volta do furo */
export const TAG_BOX = (() => {
  const origin = { x: (WORDMARK_TAG_PIVOT.x - TAG.x) * U, y: (WORDMARK_TAG_PIVOT.y - TAG.y) * U };
  const w = TAG_START_W;
  const h = TAG.h * U;
  const left = HOLE.x - origin.x;
  const top = HOLE.y - origin.y;
  return {
    w,
    h,
    left,
    top,
    origin,
    scale: u / U,
    /** quanto andar para o meio da etiqueta grande ficar no meio da tela */
    from: { x: LOGO.w / 2 - (left + w / 2), y: LOGO.h / 2 - (top + h / 2) },
  };
})();

export const openingVars = {
  "--logo-w": px(LOGO.w),
  "--logo-h": px(LOGO.h),
  "--furo-x": px(HOLE.x),
  "--furo-y": px(HOLE.y),
  "--furo-dx": px(HOLE_FROM_CENTER.x),
  "--furo-dy": px(HOLE_FROM_CENTER.y),
  "--furo-r": px(HOLE.r),
  "--tag-dx": px(TAG_BOX.from.x),
  "--tag-dy": px(TAG_BOX.from.y),
  "--tag-s": TAG_BOX.scale.toFixed(4),
};

/** Letras separadas para subirem uma por uma: "tr" é uma ligadura (uma peça só); "v" e "i" se encostam no desenho */
const parts = WORDMARK_BODY_PATH.split(/(?=M)/);
const V = "M80.7 37.1L55.1 93.5L26.1 93.5L0 36L28 36L40.9 70.3L54.2 36L80.7 36Z";
const I = "M106.1 93.5L80.7 93.5L80.7 34.8L93.4 37.4L106.1 34.8Z";
export const LETTERS = [
  { id: "v", x: 0, w: 80.8, d: V },
  { id: "i", x: 80.6, w: 25.6, d: I },
  { id: "tr", x: 106.4, w: 109, d: parts[0] + parts[4] },
  { id: "a1", x: 214.6, w: 79.3, d: parts[1] + parts[5] },
  { id: "a2", x: 293.8, w: 79.2, d: parts[2] + parts[6] },
].map((l) => ({ ...l, left: l.x * u, width: l.w * u }));
/** faixa vertical das letras: folga em cima para o pulinho e o corte logo abaixo da linha de base */
export const LETTER_Y = { y: 12, h: 84, top: 12 * u, height: 84 * u };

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
