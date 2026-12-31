"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** No Início, a partir daqui a busca da página já saiu da tela (com a foto grande no topo, ela fica depois da foto) */
const PEEK_FROM = 260;
const coverOf = () => document.querySelector<HTMLElement>("[data-cover]");
const peekFrom = () => Math.max(PEEK_FROM, (coverOf()?.offsetHeight ?? 0) + 20);

/** Como o cabeçalho aparece no celular em cada rota */
export type HeaderMode = "start" | "home" | "search" | "top" | "none";

export function headerModeFor(pathname: string): HeaderMode {
  if (pathname === "/") return "start";
  if (pathname.startsWith("/buscar")) return "search";
  if (pathname === "/perfil") return "top";
  if (pathname.startsWith("/categoria/") || pathname.startsWith("/loja/")) return "none";
  return "home";
}

/**
 * Casca do cabeçalho público (fundo do app translúcido, sem borda; no lg+ fica
 * à direita da barra lateral):
 * - publica a altura real em `--site-header-h` (as barras de filtro grudam logo abaixo);
 * - celular: "home" = saudação/endereço + busca (a busca recolhe ao rolar para baixo);
 *   "start" = só o endereço (a busca grande fica na página, embaixo da saudação; a do
 *   cabeçalho aparece ao rolar de volta para cima; por cima da foto do topo ele é de vidro); "search" = só a busca; "top" = só o endereço, sem busca (Perfil);
 *   "none" = oculto (categoria e loja têm topo próprio);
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
  /** Início: a busca do cabeçalho está à mostra (rolando para cima, com a da página fora da tela) */
  const [peek, setPeek] = useState(false);
  /** Início: o cabeçalho está por cima da foto do topo e fica transparente (só vale se a página tem a foto: globals.css) */
  const [over, setOver] = useState(true);
  /** a busca só desliza quando a pessoa rola: ao trocar de aba ela passava por cima da saudação */
  const [slides, setSlides] = useState(false);
  // página nova começa no topo: o que foi rolado na anterior não vale mais
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setPeek(false);
    setCollapsed(false);
    setSlides(false);
    setOver(true);
  }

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

  // recolher a busca ao rolar (somente celular, modos "home" e "start")
  useEffect(() => {
    if (mode !== "home" && mode !== "start") return;
    const mq = window.matchMedia("(max-width: 767px)");
    let last = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        const photo = mode === "start" ? coverOf() : null;
        // 80 = a barra (48) e a dobra da folha clara que sobe por cima da foto (32)
        if (photo) setOver(photo.getBoundingClientRect().bottom > 80);
        const dy = y - last;
        if (Math.abs(dy) < 8 && y > (mode === "start" ? peekFrom() : 72)) return;
        last = y;
        if (!mq.matches) {
          setPeek(false);
          return setCollapsed(false);
        }
        // não recolhe enquanto o usuário digita na busca
        if (ref.current?.contains(document.activeElement)) return;
        setSlides(true);
        setCollapsed(dy > 0 && y > 72);
        setPeek(dy < 0 && y > peekFrom());
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [mode]);

  const isCollapsed = mode === "start" ? !peek : mode === "home" && collapsed;

  return (
    <>
      {/* espaçador = altura do cabeçalho aberto (celular: 48 no "start" e no "top", 48 + 56 no "home", 60 no "search"; desktop 72),
          mais a margem da barra do sistema quando o app desenha por trás dela */}
      <div
        aria-hidden
        className={cn(
          "shrink-0 md:h-[calc(72px+env(safe-area-inset-top))]",
          mode === "start" || mode === "top"
            ? "h-[calc(48px+env(safe-area-inset-top))]"
            : mode === "home"
            ? "h-[calc(104px+env(safe-area-inset-top))]"
            : mode === "search"
              ? "h-[calc(60px+env(safe-area-inset-top))]"
              : pathname.startsWith("/categoria/")
                ? "h-[env(safe-area-inset-top)]"
                : "h-0",
        )}
      />
      {/* categoria não tem cabeçalho no celular: a faixa da barra do sistema fica coberta (com margem 0, some) */}
      {mode === "none" && pathname.startsWith("/categoria/") && (
        <div aria-hidden className="fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-bg/90 backdrop-blur-md md:hidden" />
      )}
      <header
        ref={ref}
        data-collapsed={isCollapsed || undefined}
        data-over={(mode === "start" && over) || undefined}
        className={cn(
          "site-header fixed inset-x-0 top-0 z-40 bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:left-[232px]",
          mode === "none" && "max-md:hidden",
          mode === "top" && "top-over-stage",
          mode === "home" && isCollapsed && "shadow-[0_1px_0_var(--color-line)]",
        )}
      >
        <div className="hidden md:block">{desktop}</div>
        <div className="md:hidden">
          {(mode === "home" || mode === "start" || mode === "top") && mobileTop}
          {mode !== "top" && <div
            className={cn(
              "grid grid-cols-[minmax(0,1fr)]",
              slides && "transition-[grid-template-rows,opacity] duration-300 ease-soft motion-reduce:transition-none",
              isCollapsed ? "grid-rows-[0fr] overflow-hidden opacity-0" : "grid-rows-[1fr] opacity-100",
            )}
            inert={isCollapsed}
          >
            <div className={cn("min-h-0", isCollapsed && "overflow-hidden")}>
              <div className={cn("px-4", mode === "search" ? "py-2" : "pb-2 pt-1")}>{search}</div>
            </div>
          </div>}
        </div>
      </header>
    </>
  );
}
