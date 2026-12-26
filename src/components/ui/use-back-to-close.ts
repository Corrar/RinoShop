"use client";

import { useEffect, useRef, type RefObject } from "react";
import { holdWindow, isNavigationClick, linkOverSheet } from "@/lib/sheet-history";

/** Links dentro da janela: `box` onde eles estão, `visit` troca a janela pela página (router.replace). `same`: é a própria página */
type Links = { box: RefObject<HTMLElement | null>; visit: (to: string, same: boolean) => void };

/**
 * O Voltar do celular fecha a janela em vez de sair da página, e fechar por outro caminho não deixa um
 * Voltar que não faz nada. É o jeito de toda janela do app (o Sheet já usa). `open`: true numa janela que
 * só existe na tela enquanto está aberta. `busy`: enviando, o Voltar não fecha.
 */
export function useBackToClose(open: boolean, onClose: () => void, { busy = false, links }: { busy?: boolean; links?: Links } = {}) {
  const live = useRef({ onClose, busy, links });
  useEffect(() => {
    live.current = { onClose, busy, links };
  });
  useEffect(() => {
    if (!open) return;
    const release = holdWindow(() => live.current.onClose(), { busy: () => live.current.busy });
    let navigating = false;
    const box = live.current.links?.box.current;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!a || !isNavigationClick(e, a, window.location.origin)) return;
      e.preventDefault(); // o <Link> respeita e não navega: a troca é por aqui
      const { closes, go } = linkOverSheet(a.href, window.location);
      if (go) {
        navigating = true;
        live.current.links?.visit(go, closes);
      }
      if (closes) live.current.onClose();
    };
    // no bloco, e não no onClickCapture do React (que ouve no documento): a pergunta de
    // "alterações não salvas" vem antes
    box?.addEventListener("click", onClick, true);
    return () => {
      box?.removeEventListener("click", onClick, true);
      release({ navigating });
    };
  }, [open]);
}
