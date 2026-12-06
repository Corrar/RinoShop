"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type SectionTab = { id: string; label: string; count: number };

/**
 * Abas horizontais das seções do cardápio (controladas), estilo iFood:
 * texto cinza, ativa em vermelho com sublinhado vermelho.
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
      className={cn("no-scrollbar relative flex min-w-0 gap-5 overflow-x-auto scroll-smooth", className)}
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
              "relative inline-flex h-11 shrink-0 items-center text-[14.5px] whitespace-nowrap transition-colors duration-200",
              on ? "font-medium text-coral" : "text-fg-2 hover:text-fg",
            )}
          >
            {s.label}
            <i
              aria-hidden
              className={cn(
                "absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-coral transition-opacity duration-200",
                on ? "opacity-100" : "opacity-0",
              )}
            />
          </a>
        );
      })}
    </nav>
  );
}
