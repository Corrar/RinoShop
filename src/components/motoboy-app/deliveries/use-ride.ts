"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useVisibleViewport } from "@/components/site/use-visible-viewport";
import { useBackToClose } from "@/components/ui/use-back-to-close";

/** O cartão de baixo da navegação: aberto ou não, chegou na loja, digitando o código, e quanto do mapa ele cobre */
export function useRide(on: boolean, orderId: string | null, /** voltando para a loja: não há código para digitar */ back: boolean, leave: () => void) {
  const id = useId();
  const [state, setState] = useState({ order: orderId, open: false, typing: false });
  const [arrivedAt, setArrived] = useState<string | null>(null);
  // outra entrega, ou voltou para a lista: começa recolhido
  const key = on ? orderId : null;
  if (state.order !== key) setState({ order: key, open: false, typing: false });
  else if (back && state.typing) setState({ ...state, typing: false });
  const visible = useVisibleViewport(on);
  const head = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [cover, setCover] = useState(170);
  useBackToClose(on, leave);
  const { typing } = state;
  useEffect(() => {
    if (!on || typing) return;
    const measure = new ResizeObserver(() => setCover((head.current?.offsetHeight ?? 0) + (foot.current?.offsetHeight ?? 0)));
    for (const el of [head.current, foot.current]) if (el) measure.observe(el);
    return () => measure.disconnect();
  }, [on, typing]);
  useEffect(() => {
    if (on) head.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus({ preventScroll: true });
  }, [on]);
  const set = (more: { open: boolean; typing: boolean }) => setState({ order: key, ...more });
  return {
    id, head, foot, body, cover, leave, ...state,
    arrived: arrivedAt === orderId,
    // teclado aberto: o cartão fica acima dele
    style: visible && { bottom: `calc(100dvh - ${Number(visible.top) + Number(visible.height)}px)`, maxHeight: Number(visible.height) - 8 },
    toggle: (open: boolean) => set({ open, typing: false }),
    close: () => set({ open: false, typing: false }),
    /** só na tela: abre os itens para conferir */
    arrive: () => {
      setArrived(orderId);
      set({ open: true, typing: false });
    },
    code: () => {
      // o iPhone só abre o teclado se o foco vier dentro do toque
      flushSync(() => set({ open: true, typing: true }));
      const field = body.current?.querySelector<HTMLElement>(`#entrega-${CSS.escape(orderId ?? "")} [data-codigo]`);
      const input = field?.querySelector("input");
      input?.focus({ preventScroll: true });
      window.setTimeout(() => field?.scrollIntoView({ block: "end" }), 320);
    },
  };
}
