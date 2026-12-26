"use client";

import { useEffect, useRef } from "react";

/**
 * Vai até a seção quando o link trouxe a âncora dela (/perfil#selos). Numa página com loading.tsx o Next
 * procura a âncora no esqueleto, não acha e desiste; aqui a seção se mostra quando chega.
 */
export function ScrollToHash({ id }: { id: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    const t = requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(t);
  }, [id]);
  return <span ref={ref} aria-hidden className="block scroll-mt-[calc(var(--site-header-h,108px)+24px)]" />;
}
