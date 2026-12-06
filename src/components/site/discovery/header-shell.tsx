"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Casca do cabeçalho público:
 * - publica a altura real em `--site-header-h` (as barras de filtro grudam logo abaixo);
 * - no celular, recolhe a linha da busca ao rolar para baixo e mostra ao rolar para cima.
 * O cabeçalho é `fixed` com um espaçador de altura constante: recolher não muda o
 * fluxo da página (evita o "pula-pula" do scroll anchoring).
 */
export function HeaderShell({ top, bottom, className }: { top: ReactNode; bottom: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  // altura → variável CSS
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--site-header-h", `${Math.round(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--site-header-h");
    };
  }, []);

  // recolher ao rolar (somente celular)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    let last = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - last;
        if (Math.abs(dy) < 8 && y > 72) return;
        last = y;
        if (!mq.matches) return setCollapsed(false);
        // não recolhe enquanto o usuário digita na busca
        if (ref.current?.contains(document.activeElement)) return;
        setCollapsed(dy > 0 && y > 72);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      {/* espaçador = altura do cabeçalho aberto (linha 56px + busca 54px no celular; 64px no desktop) */}
      <div aria-hidden className="h-[110.5px] shrink-0 md:h-[64.5px]" />
      <header
        ref={ref}
        data-collapsed={collapsed || undefined}
        className={cn(
          "fixed inset-x-0 top-0 z-40 border-b-[.5px] border-line bg-bg/85 backdrop-blur-xl backdrop-saturate-150",
          className,
        )}
      >
        {top}
        <div
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-soft motion-reduce:transition-none md:hidden",
            collapsed ? "grid-rows-[0fr] overflow-hidden opacity-0" : "grid-rows-[1fr] opacity-100",
          )}
          inert={collapsed}
        >
          <div className={cn("min-h-0", collapsed && "overflow-hidden")}>{bottom}</div>
        </div>
      </header>
    </>
  );
}
