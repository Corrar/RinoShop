"use client";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { GlassCardProps } from "@/components/liquid-glass/glass-card";
import { cn } from "@/lib/utils";
import { hasGpu, liquidAllowed, PLAIN } from "./liquid-rules";

/** brand: em andamento; ok: pronto; fix: falta algo; off: só informa */
export type GlassTone = "brand" | "ok" | "fix" | "off";

/**
 * Placa de vidro com manchas de cor por trás (.vf-stage, em globals.css), do tamanho dos outros cartões. No máximo duas
 * por tela. O vidro líquido entra atrás do conteúdo, sem mexer nele: um campo com foco não se perde quando o motor chega.
 */
export function GlassCard({ tone, liquid, label, labelledBy, className, children }: {
  tone: GlassTone;
  /** Vidro líquido (WebGL). Só onde a página rola inteira: dentro de uma caixa que rola ele refaz o fundo a cada quadro */
  liquid?: boolean;
  label?: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} aria-labelledby={labelledBy} data-tone={tone} className="vf-stage min-w-0 rounded-[20px] sm:rounded-[26px]">
      {liquid && <Liquid tone={tone} />}
      <span className="vf-plate glass" aria-hidden data-glass-skip="" />
      {/* data-glass-skip: o motor desenha o que está atrás do vidro, e nada do que está escrito ou anexado aqui é da conta dele */}
      <div data-glass-skip="" className={cn("relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 p-4 text-ink sm:p-5", className)}>
        {children}
      </div>
    </section>
  );
}

/** O motor vem num arquivo à parte, com a tela já pronta. Sem ele, ou se ele cair, vale a placa em CSS */
function Liquid({ tone }: { tone: GlassTone }) {
  const [Card, setCard] = useState<ComponentType<GlassCardProps> | null>(null);
  const [allowed, setAllowed] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const queries = PLAIN.map((q) => window.matchMedia(q));
    const check = () => setAllowed(liquidAllowed({ webgl2: "WebGL2RenderingContext" in window, saveData: !!net?.saveData, matches: (q) => window.matchMedia(q).matches }));
    check();
    queries.forEach((q) => q.addEventListener("change", check));
    return () => queries.forEach((q) => q.removeEventListener("change", check));
  }, []);

  useEffect(() => {
    if (!allowed) return;
    let on = true;
    const load = () => {
      if (!hasGpu(document.createElement("canvas"))) return;
      void import("@/components/liquid-glass/glass-card").then(
        (m) => on && setCard(() => m.GlassCard),
        () => {},
      );
    };
    // o Safari não tem requestIdleCallback
    const idle = typeof requestIdleCallback === "function";
    const id = idle ? requestIdleCallback(load, { timeout: 2500 }) : window.setTimeout(load, 600);
    return () => {
      on = false;
      if (idle) cancelIdleCallback(id);
      else clearTimeout(id);
    };
  }, [allowed]);

  // a cor mudou atrás do vidro: ele só olha de novo quando alguém avisa. No tema, depois que a troca de cores assenta
  useEffect(() => {
    const look = () => box.current?.firstElementChild?.dispatchEvent(new Event("glass-measure"));
    look();
    let wait = 0;
    const theme = new MutationObserver(() => {
      clearTimeout(wait);
      wait = window.setTimeout(look, 700);
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    return () => {
      theme.disconnect();
      clearTimeout(wait);
    };
  }, [tone]);

  return (
    <span ref={box} aria-hidden className="contents">
      {Card && allowed && <Card surface="frosted" className="vf-liquid rounded-[inherit]" />}
    </span>
  );
}
