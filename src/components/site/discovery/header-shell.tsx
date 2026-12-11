"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Como o cabeçalho aparece no celular em cada rota */
export type HeaderMode = "home" | "search" | "none";

export function headerModeFor(pathname: string): HeaderMode {
  if (pathname.startsWith("/buscar")) return "search";
  if (pathname.startsWith("/categoria/") || pathname.startsWith("/loja/")) return "none";
  return "home";
}

/**
 * Casca do cabeçalho público (fundo do app translúcido, sem borda; no lg+ fica
 * à direita da barra lateral):
 * - publica a altura real em `--site-header-h` (as barras de filtro grudam logo abaixo);
 * - celular: "home" = saudação/endereço + busca (a busca recolhe ao rolar para baixo);
 *   "search" = só a busca; "none" = oculto (categoria e loja têm topo próprio);
 * - desktop: sempre a barra única `desktop`.
 * O cabeçalho é `fixed` com um espaçador de altura constante: recolher não muda o
 * fluxo da página (evita o "pula-pula" do scroll anchoring).
 */
export function HeaderShell({
  mobileTop,
  desktop,
  search,
}: {
  mobileTop: ReactNode;
  desktop: ReactNode;
  search: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const mode = headerModeFor(pathname);
  const [collapsed, setCollapsed] = useState(false);

  // altura → variável CSS (0 quando oculto no celular)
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
  }, [mode]);

  // recolher a busca ao rolar (somente celular, modo "home")
  useEffect(() => {
    if (mode !== "home") return;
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
  }, [mode]);

  const isCollapsed = mode === "home" && collapsed;

  return (
    <>
      {/* espaçador = altura do cabeçalho aberto (celular: 52 + 60 no "home", 64 no "search"; desktop 72) */}
      <div
        aria-hidden
        className={cn(
          "shrink-0 md:h-[72px]",
          mode === "home" ? "h-[112px]" : mode === "search" ? "h-[64px]" : "h-0",
        )}
      />
      <header
        ref={ref}
        data-collapsed={isCollapsed || undefined}
        className={cn(
          "fixed inset-x-0 top-0 z-40 bg-bg/90 backdrop-blur-md lg:left-[232px]",
          mode === "none" && "max-md:hidden",
          isCollapsed && "shadow-[0_1px_0_var(--color-line)]",
        )}
      >
        <div className="hidden md:block">{desktop}</div>
        <div className="md:hidden">
          {mode === "home" && mobileTop}
          <div
            className={cn(
              "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-soft motion-reduce:transition-none",
              isCollapsed ? "grid-rows-[0fr] overflow-hidden opacity-0" : "grid-rows-[1fr] opacity-100",
            )}
            inert={isCollapsed}
          >
            <div className={cn("min-h-0", isCollapsed && "overflow-hidden")}>
              <div className={cn("px-4", mode === "search" ? "py-2" : "pb-3 pt-1")}>{search}</div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
