"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Abas fixas das seções do catálogo, com destaque da seção visível (scroll-spy) */
export function SectionTabs({ sections }: { sections: { id: string; label: string; count: number }[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting);
        const first = sections.find((s) => visible.get(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-150px 0px -55% 0px" },
    );
    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [sections]);

  // mantém a aba ativa visível no trilho horizontal
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (nav && el) nav.scrollTo({ left: el.offsetLeft - nav.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  if (sections.length < 2) return null;
  return (
    <div className="sticky top-16 z-20 -mx-4 border-b-[.5px] border-line bg-bg/85 px-4 py-2.5 backdrop-blur-xl sm:mx-0 sm:rounded-full sm:border-[.5px] sm:border-line-2 sm:bg-card/85 sm:px-1.5 sm:py-1.5">
      <div ref={navRef} className="no-scrollbar relative flex gap-1 overflow-x-auto">
        {sections.map((s) => (
          <a
            key={s.id}
            data-id={s.id}
            href={`#${s.id}`}
            onClick={() => setActive(s.id)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
              active === s.id ? "bg-fg text-ink" : "text-fg-2 hover:bg-hover hover:text-fg",
            )}
          >
            {s.label}
            <span className={cn("font-mono text-[10.5px]", active === s.id ? "text-ink/60" : "text-fg-3")}>{s.count}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
