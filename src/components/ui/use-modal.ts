"use client";

import { useEffect, useRef, type RefObject } from "react";
import { lockPage } from "@/lib/page-lock";

export const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Para onde o Tab vai quando sairia da janela (null = segue normal). `back`: Shift+Tab */
export function wrapFocus(box: HTMLElement, els: HTMLElement[], active: Element | null, back: boolean): HTMLElement | null {
  // nada para focar dentro dela: fica na própria janela
  const first = els[0] ?? box;
  const last = els[els.length - 1] ?? box;
  // recém-aberta, o foco está na própria janela: para trás, ele iria para a página
  if (back && (active === first || active === box)) return last;
  if (!back && active === last) return first;
  return box.contains(active) ? null : first;
}

/** janelas abertas, da de baixo para a de cima, e quem abriu cada uma */
const stack: { opener: HTMLElement | null }[] = [];

/**
 * Teclado de uma janela aberta: o foco entra em `focus`, o Tab não sai dela, o Esc chama `onEscape`, e ao
 * fechar o foco volta a quem abriu. Só vale para a janela de cima. Devolve como encerrar.
 */
export function trapKeys(box: () => HTMLElement | null, { focus, onEscape }: { focus?: HTMLElement | null; onEscape: () => void }): () => void {
  const me = { opener: document.activeElement instanceof HTMLElement ? document.activeElement : null };
  stack.push(me);
  focus?.focus({ preventScroll: true });
  const onKey = (e: KeyboardEvent) => {
    const el = box();
    if (stack[stack.length - 1] !== me || !el) return;
    if (e.key === "Escape") {
      // Esc com a lista de um select aberta fecha só a lista
      if (e.target instanceof HTMLOptionElement) return;
      e.preventDefault();
      return onEscape();
    }
    if (e.key !== "Tab") return;
    const els = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    const to = wrapFocus(el, els, document.activeElement, e.shiftKey);
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  document.addEventListener("keydown", onKey);
  return () => {
    document.removeEventListener("keydown", onKey);
    const above = stack[stack.indexOf(me) + 1];
    stack.splice(stack.indexOf(me), 1);
    // outra janela continua aberta em cima: o foco é dela, e quem abriu esta fica para quando ela fechar
    if (above) return void (document.contains(above.opener) || (above.opener = me.opener));
    if (document.contains(me.opener)) me.opener?.focus({ preventScroll: true });
  };
}

/**
 * Comportamento de janela modal: trava a rolagem da página atrás, põe o foco em `focus` (ou na
 * janela), prende o Tab dentro dela, fecha com Esc (menos quando `busy`) e devolve o foco a quem
 * abriu ao fechar. O Voltar do celular é com useBackToClose, ao lado.
 */
export function useModal(dialog: RefObject<HTMLElement | null>, onEscape: () => void, busy = false, focus?: RefObject<HTMLElement | null>) {
  const live = useRef({ onEscape, busy });
  useEffect(() => {
    live.current = { onEscape, busy };
  });
  useEffect(() => {
    const unlock = lockPage();
    const release = trapKeys(() => dialog.current, {
      focus: focus?.current ?? dialog.current,
      onEscape: () => void (live.current.busy || live.current.onEscape()),
    });
    return () => {
      release();
      unlock();
    };
    // só ao abrir e fechar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
