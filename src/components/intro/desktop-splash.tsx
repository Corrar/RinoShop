import type { CSSProperties } from "react";
import { WORDMARK_BODY_PATH, WORDMARK_TAG_PATH, WORDMARK_TAG_PIVOT, WORDMARK_VIEWBOX } from "@/components/brand/wordmark-path";
import { Emoji } from "@/components/brand/emoji";

/** Categorias da cidade que voam até o logotipo (posição a partir do centro) */
const ORBS = [
  { char: "🍕", x: "-31vw", y: "-24vh", r: "-18deg", d: 120, s: 1 },
  { char: "👗", x: "29vw", y: "-27vh", r: "14deg", d: 220, s: 0.9 },
  { char: "💊", x: "-36vw", y: "13vh", r: "12deg", d: 300, s: 0.82 },
  { char: "🛒", x: "35vw", y: "17vh", r: "-10deg", d: 180, s: 1.05 },
  { char: "👟", x: "-15vw", y: "33vh", r: "20deg", d: 380, s: 0.78 },
  { char: "✂️", x: "17vw", y: "34vh", r: "-16deg", d: 260, s: 0.86 },
  { char: "🐾", x: "-19vw", y: "-37vh", r: "8deg", d: 340, s: 0.72 },
  { char: "🔧", x: "21vw", y: "-38vh", r: "-6deg", d: 420, s: 0.7 },
];

/**
 * Abertura no computador: a vitrine da cidade "acende". As categorias chegam das
 * bordas e ficam flutuando, anéis de luz se abrem do centro, o logotipo surge da
 * esquerda para a direita, a etiqueta do "i" cai e balança, um reflexo de vidro
 * atravessa a tela e uma barra fina mostra o carregamento. Só CSS (globals.css,
 * ".sd-*"); aparece quando o IntroScript marca o <html> com data-splash.
 */
export function DesktopSplash() {
  return (
    <div className="vitraa-splash-desk" aria-hidden>
      <div className="sd-glow" />
      <div className="sd-rings">
        <span />
        <span style={{ "--d": "380ms" } as CSSProperties} />
        <span style={{ "--d": "760ms" } as CSSProperties} />
      </div>
      {ORBS.map((o) => (
        <span
          key={o.char}
          className="sd-orb"
          style={{ "--x": o.x, "--y": o.y, "--r": o.r, "--d": `${o.d}ms`, "--s": o.s } as CSSProperties}
        >
          <Emoji char={o.char} />
        </span>
      ))}
      <div className="sd-center">
        <svg viewBox={WORDMARK_VIEWBOX} className="sd-logo w-[min(30vw,360px)] overflow-visible text-white">
          <path className="sd-word" d={WORDMARK_BODY_PATH} fill="currentColor" fillRule="evenodd" />
          <path
            className="sd-tag"
            d={WORDMARK_TAG_PATH}
            fill="currentColor"
            fillRule="evenodd"
            style={{ transformOrigin: `${WORDMARK_TAG_PIVOT.x}px ${WORDMARK_TAG_PIVOT.y}px` }}
          />
        </svg>
        <p className="sd-tagline">O comércio da sua cidade, num só lugar</p>
        <span className="sd-bar">
          <span />
        </span>
      </div>
      <div className="sd-sheen" />
    </div>
  );
}
