"use client";

import { useEffect, useState, type CSSProperties } from "react";

/**
 * Com o teclado do celular aberto, a tela "visível" encolhe, mas `position: fixed`
 * continua medindo a tela inteira: uma folha presa embaixo fica atrás do teclado.
 * Este gancho devolve o estilo para encaixar a camada fixa só na área visível
 * (acima do teclado). Sem teclado, devolve undefined e nada muda.
 */
export function useVisibleViewport(active: boolean): CSSProperties | undefined {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    const update = () => {
      // teclado: a área visível perde um bom pedaço sem ser zoom de pinça
      const covered = window.innerHeight - vv.height;
      setBox(covered > 80 && vv.scale < 1.05 ? { top: vv.offsetTop, height: vv.height } : null);
    };
    const first = requestAnimationFrame(update); // estado de agora (o teclado pode já estar aberto)
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(first);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [active]);

  if (!active || !box) return undefined;
  return { top: box.top, height: box.height, bottom: "auto" };
}
