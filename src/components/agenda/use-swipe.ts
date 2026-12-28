"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";

/**
 * Deslizar para o lado com o dedo: +1 = próximo (dedo para a esquerda), -1 = anterior. O elemento precisa de
 * `touch-action: pan-y`, para a rolagem da página continuar do navegador. O toque que virou arrasto não clica em nada.
 */
export function useSwipe(onStep: ((dir: 1 | -1) => void) | undefined) {
  const from = useRef<{ x: number; y: number; id: number } | null>(null);
  const swallow = useRef(false);
  return {
    onPointerDown: (e: PointerEvent) => {
      swallow.current = false;
      from.current = onStep && e.isPrimary && e.pointerType !== "mouse" ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
    },
    onPointerUp: (e: PointerEvent) => {
      const f = from.current;
      from.current = null;
      if (!f || f.id !== e.pointerId) return;
      const dx = e.clientX - f.x;
      if (Math.abs(dx) < 48 || Math.abs(dx) < 1.5 * Math.abs(e.clientY - f.y)) return;
      swallow.current = true;
      // o clique do fim do arrasto sai neste mesmo instante; depois dele, tudo volta ao normal
      setTimeout(() => (swallow.current = false), 0);
      onStep?.(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => {
      from.current = null;
    },
    onClickCapture: (e: MouseEvent) => {
      if (!swallow.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
