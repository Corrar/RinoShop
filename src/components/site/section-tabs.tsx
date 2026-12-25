"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type SectionTab = { id: string; label: string; count: number };

/**
 * Abas horizontais das seções do cardápio (controladas): texto cinza e a
 * ativa numa pílula clara flutuante.
 * A aba ativa (scroll-spy feito pelo pai) é mantida visível no trilho.
 */
export function SectionTabs({
  sections,
  active,
  onSelect,
  className,
  label = "Seções do cardápio",
}: {
  sections: SectionTab[];
  active: string | null;
  onSelect: (id: string) => void;
  className?: string;
  label?: string;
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
      aria-label={label}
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
              "hit-y relative my-1.5 inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] whitespace-nowrap sm:h-9 sm:px-3.5 sm:text-[14.5px] transition-[background-color,color,box-shadow] duration-200",
              on ? "bg-card font-medium text-ink shadow-float" : "text-fg-2 hover:text-ink",
            )}
          >
            {s.label}
          </a>
        );
      })}
    </nav>
  );
}
