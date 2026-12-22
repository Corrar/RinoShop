"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Trilho horizontal (Top 10, ofertas…). No celular rola com o dedo; no desktop
 * o último cartão ficava cortado sem jeito de rolar com o mouse, então ganha
 * setas e um esmaecimento na borda que ainda tem conteúdo.
 */
export function Rail({
  children,
  className,
  style,
  scrollerRef,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** o elemento que rola, para quem precisa saber qual cartão está na tela */
  scrollerRef?: RefObject<HTMLDivElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useImperativeHandle(scrollerRef, () => ref.current as HTMLDivElement);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft >= max - 4 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [measure]);

  function page(dir: 1 | -1) {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  }

  const arrow =
    "absolute top-[38%] z-10 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-card text-ink shadow-float transition-[opacity,transform] duration-200 hover:scale-105 active:scale-95 lg:grid";

  return (
    <div className="group/rail relative">
      <div
        ref={ref}
        style={style}
        className={cn(
          "stagger no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0",
          // esmaece só a borda que ainda tem cartões escondidos (desktop)
          !edge.end && "lg:[mask-image:linear-gradient(90deg,#000_calc(100%-72px),transparent)]",
          !edge.start && !edge.end && "lg:[mask-image:linear-gradient(90deg,transparent,#000_72px,#000_calc(100%-72px),transparent)]",
          !edge.start && edge.end && "lg:[mask-image:linear-gradient(90deg,transparent,#000_72px)]",
          className,
        )}
      >
        {children}
      </div>
      <button
        type="button"
        onClick={() => page(-1)}
        aria-label="Ver anteriores"
        tabIndex={edge.start ? -1 : 0}
        className={cn(arrow, "-left-4", edge.start && "pointer-events-none opacity-0")}
      >
        <ChevronLeft className="size-5" />
      </button>
      <button
        type="button"
        onClick={() => page(1)}
        aria-label="Ver mais"
        tabIndex={edge.end ? -1 : 0}
        className={cn(arrow, "-right-4", edge.end && "pointer-events-none opacity-0")}
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  );
}
