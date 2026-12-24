"use client";

import { useEffect, type RefObject } from "react";

/**
 * Comportamento de janela modal: trava a rolagem da página atrás, põe o foco em `focus` (ou na
 * janela), prende o Tab dentro dela, fecha com Esc (menos quando `busy`) e devolve o foco a quem
 * abriu ao fechar.
 */
export function useModal(dialog: RefObject<HTMLElement | null>, onEscape: () => void, busy = false, focus?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (focus?.current ?? dialog.current)?.focus();
    return () => {
      document.body.style.overflow = prev;
      opener?.focus();
    };
    // só ao abrir e fechar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const box = dialog.current;
      // Esc com a lista de um select aberta fecha só a lista
      if (e.key === "Escape" && !busy && !(e.target instanceof HTMLOptionElement)) onEscape();
      if (e.key !== "Tab" || !box) return;
      const els = [...box.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),[tabindex="0"]')];
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!box.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog, onEscape, busy]);
}
