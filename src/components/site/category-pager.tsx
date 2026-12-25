"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Trilho horizontal paginado com bolinhas de posição no estilo iFood. Cada
 * filho é uma página (use `sm:contents` nela para virar grade no desktop).
 */
export function CategoryPager({ children, pages, className }: { children: ReactNode; pages: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const first = el.firstElementChild as HTMLElement | null;
      const w = (first?.offsetWidth ?? el.clientWidth) + 16 || 1;
      setPage(Math.min(pages - 1, Math.max(0, Math.round(el.scrollLeft / w))));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [pages]);

  return (
    <div className={className}>
      <div
        ref={ref}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(104px,1fr))] sm:gap-3 sm:overflow-visible sm:px-0"
      >
        {children}
      </div>
      {pages > 1 && (
        <div className="mt-2.5 flex justify-center gap-1.5 sm:hidden" aria-hidden>
          {Array.from({ length: pages }, (_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300",
                i === page ? "w-4 bg-ink" : "w-1.5 bg-line-2",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}
