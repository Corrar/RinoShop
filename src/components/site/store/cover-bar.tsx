"use client";

import { useLayoutEffect, useRef } from "react";
import { systemBar } from "@/components/theme/bar-color";

/**
 * Topo contínuo: no celular, a barra do relógio fica da cor do alto da capa enquanto a capa
 * aparece, e volta ao fundo do app quando ela rola para fora ou a pessoa sai da loja.
 * Fica logo antes do <StoreHeader> (a capa é o primeiro elemento dele).
 */
export function CoverBar({ color, served }: { color: string; served: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const mark = ref.current;
    const cover = mark?.nextElementSibling?.firstElementChild;
    if (!mark || !cover) return;
    const bar = systemBar();
    const owner = {};
    const show = (visible: boolean) => bar.setCover(owner, { color, visible });
    show(cover.getBoundingClientRect().bottom > 0);
    const seen = new IntersectionObserver((list) => show(list[list.length - 1].isIntersecting), { rootMargin: "-1px 0px 0px 0px" });
    seen.observe(cover);
    return () => {
      seen.disconnect();
      bar.setCover(owner, null, [color, served]);
    };
  }, [color, served]);

  return <span ref={ref} hidden />;
}
