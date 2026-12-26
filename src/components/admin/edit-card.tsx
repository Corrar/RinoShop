"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** de xl para cima o formulário fica ao lado da lista (xl:grid-cols das páginas), sempre à vista */
const BESIDE = "(min-width: 80rem)";

/**
 * Cartão do formulário de editar (?edit=<id>). No celular ele vem depois da lista inteira: tocar em Editar
 * leva até ele e, ao salvar ou cancelar, a tela volta para onde a pessoa estava na lista.
 */
export function EditCard({ editing, children }: { editing: string | null; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const from = useRef<number | null>(null);
  useEffect(() => {
    if (!editing) {
      if (from.current !== null) window.scrollTo({ top: from.current, behavior: "instant" });
      from.current = null;
      return;
    }
    const show = () => {
      if (!card.current || window.matchMedia(BESIDE).matches) return;
      from.current = window.scrollY;
      card.current.focus({ preventScroll: true });
      card.current.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    show();
    // subiu a lista e tocou em Editar no mesmo item: o endereço não muda, então o efeito não roda de novo
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (link && !card.current?.contains(link) && new URLSearchParams(link.search).get("edit") === editing) show();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [editing]);
  return (
    <div ref={card} tabIndex={-1} className="h-fit scroll-mt-24 outline-none xl:sticky xl:top-6 xl:max-h-[calc(100dvh-48px)] xl:overflow-y-auto">
      {children}
    </div>
  );
}
