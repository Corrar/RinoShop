import type { CSSProperties } from "react";
import { WORDMARK_TAG_PATH } from "@/components/brand/wordmark-path";
import { FRAME_PATH, LETTERS, LETTER_Y, TAG, TAG_BOX, WALL, openingVars } from "./opening";

const at = (p: { x: number; y: number }) => `${p.x}px ${p.y}px`;

/**
 * Abertura no celular. A etiqueta do ícone (que o próprio celular já mostrava no centro) se agacha,
 * salta girando e cai como pingo do "i"; as letras sobem por baixo dela e sentem a batida. Na saída
 * as letras descem, a etiqueta volta ao centro, fica em pé e vira uma vitrine: o app aparece dentro
 * dela, e ela se abre até tomar a tela.
 * Tudo anda só com transform e opacity, cada peça no seu elemento: o celular anima pela placa de
 * vídeo e não engasga enquanto o app ainda carrega. CSS em globals.css, ".vs-*".
 */
export function PhoneSplash() {
  const box = `${TAG.x} ${TAG.y} ${TAG.w} ${TAG.h}`;
  return (
    <div className="vitraa-splash" style={openingVars as CSSProperties} aria-hidden>
      <span className="vs-back" />
      <div className="vs-logo">
        {LETTERS.map((l) => (
          <span key={l.id} className="vs-slot" style={{ left: l.left, width: l.width, top: LETTER_Y.top, height: LETTER_Y.height, "--far": l.far } as CSSProperties}>
            <svg viewBox={`${l.x} ${LETTER_Y.y} ${l.w} ${LETTER_Y.h}`} className="vs-letter">
              <path d={l.d} fill="#fff" fillRule="evenodd" />
            </svg>
          </span>
        ))}
        <span className="vs-arc">
          <span className="vs-lift">
            <span className="vs-tag" style={{ left: TAG_BOX.left, top: TAG_BOX.top, width: TAG_BOX.w, height: TAG_BOX.h, transformOrigin: at(TAG_BOX.origin) }}>
              {/* parede vermelha com o recorte da etiqueta: só entra na saída */}
              {WALL.map((w, i) => (
                <span key={i} className="vs-wall" style={w} />
              ))}
              <svg viewBox={box} className="vs-wall">
                <path d={FRAME_PATH} fill="var(--color-brand)" fillRule="evenodd" />
              </svg>
              <svg viewBox={box} className="vs-swing" style={{ transformOrigin: at(TAG_BOX.hole) }}>
                <path d={WORDMARK_TAG_PATH} fill="#fff" fillRule="evenodd" />
              </svg>
            </span>
          </span>
        </span>
      </div>
    </div>
  );
}
