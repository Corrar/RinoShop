"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type SectionTab = { id: string; label: string; count: number };

/**
 * Abas horizontais das seções do cardápio (controladas).
 * A aba ativa (scroll-spy feito pelo pai) é mantida visível no trilho.
 */
export function SectionTabs({
  sections,
  active,
  onSelect,
  className,
}: {
  sections: SectionTab[];
  active: string | null;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (!nav || !el) return;
    const left = el.offsetLeft - nav.clientWidth / 2 + el.clientWidth / 2;
    nav.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [active]);

  return (
    <nav
      ref={navRef}
      aria-label="Seções do cardápio"
      className={cn("no-scrollbar relative flex min-w-0 gap-1 overflow-x-auto scroll-smooth", className)}
    >
      {sections.map((s) => {
        const on = active === s.id;
        return (
          <a
            key={s.id}
            data-id={s.id}
            href={`#${s.id}`}
            aria-current={on ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault();
              onSelect(s.id);
            }}
            className={cn(
              "relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium whitespace-nowrap transition-[background-color,color] duration-200",
              on ? "bg-fg text-ink" : "text-fg-2 hover:bg-hover hover:text-fg",
            )}
          >
            {s.label}
            <span className={cn("font-mono text-[10.5px] tabular-nums", on ? "text-ink/55" : "text-fg-3")}>{s.count}</span>
          </a>
        );
      })}
    </nav>
  );
}
