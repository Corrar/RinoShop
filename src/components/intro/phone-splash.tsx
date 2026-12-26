import type { CSSProperties } from "react";
import { WORDMARK_TAG_PATH } from "@/components/brand/wordmark-path";
import { LETTERS, LETTER_Y, TAG, TAG_BOX, openingVars } from "./opening";

/**
 * Abertura no celular: a etiqueta do ícone (que o próprio celular já mostrava no centro) toma
 * impulso, voa e vira o pingo do "i"; as letras sobem uma por uma; a etiqueta balança presa pelo
 * furo. Na saída, o app aparece por dentro do furo, que cresce até tomar a tela.
 * Cada peça é um elemento próprio (e não um pedaço de um SVG só): assim o celular anima pela placa
 * de vídeo e não engasga enquanto o app ainda carrega. CSS em globals.css, ".vs-*".
 */
export function PhoneSplash() {
  const box = `${TAG.x} ${TAG.y} ${TAG.w} ${TAG.h}`;
  return (
    <div className="vitraa-splash" style={openingVars as CSSProperties} aria-hidden>
      <div className="vs-logo">
        {LETTERS.map((l, i) => (
          <span key={l.id} className="vs-slot" style={{ left: l.left, width: l.width, top: LETTER_Y.top, height: LETTER_Y.height }}>
            <svg viewBox={`${l.x} ${LETTER_Y.y} ${l.w} ${LETTER_Y.h}`} className="vs-letter" style={{ "--i": i } as CSSProperties}>
              <path d={l.d} fill="#fff" fillRule="evenodd" />
            </svg>
          </span>
        ))}
        <span className="vs-ring" />
        <span
          className="vs-tag"
          style={{ left: TAG_BOX.left, top: TAG_BOX.top, width: TAG_BOX.w, height: TAG_BOX.h, transformOrigin: `${TAG_BOX.origin.x}px ${TAG_BOX.origin.y}px` }}
        >
          <span className="vs-swing" style={{ transformOrigin: `${TAG_BOX.origin.x}px ${TAG_BOX.origin.y}px` }}>
            {/* contorno vermelho: separa a etiqueta das letras enquanto passa por cima delas */}
            <svg viewBox={box} className="vs-rim">
              <path d={WORDMARK_TAG_PATH} fill="none" stroke="var(--color-brand)" strokeWidth={5} strokeLinejoin="round" />
            </svg>
            <svg viewBox={box}>
              <path d={WORDMARK_TAG_PATH} fill="#fff" fillRule="evenodd" />
            </svg>
          </span>
        </span>
      </div>
    </div>
  );
}
