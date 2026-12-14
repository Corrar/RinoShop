"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Chips do topo da sala: levam até cada fala e marcam (branco com contorno)
 * a que está na tela, como o chip ativo da conversa.
 */
export function TeamChips({ items }: { items: { id: string; label: string; icon: ReactNode }[] }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        // a primeira fala visível na faixa do meio da tela ganha o chip
        const first = items.find((i) => (seen.get(i.id) ?? 0) > 0);
        if (first) setActive(first.id);
      },
      { rootMargin: "-25% 0px -45% 0px", threshold: [0, 0.01, 0.5, 1] },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);

  return (
    <>
      {items.map((i) => (
        <a
          key={i.id}
          href={`#${i.id}`}
          aria-current={active === i.id ? "location" : undefined}
          onClick={() => setActive(i.id)}
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2 pr-3.5 text-[13.5px] font-semibold text-ink transition-[background-color,box-shadow] duration-200",
            active === i.id ? "bg-card shadow-[inset_0_0_0_1.5px_var(--color-ink)]" : "bg-sunken/80 hover:bg-sunken",
          )}
        >
          {i.icon}
          {i.label}
        </a>
      ))}
    </>
  );
}
