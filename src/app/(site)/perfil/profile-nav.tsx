"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { GlassPill, useGlassPill } from "@/components/ui/glass";
import { cn } from "@/lib/utils";

/** Menu do Perfil no computador: a pílula de vidro desliza até a seção escolhida */
export function ProfileNav({ items, value }: { items: { key: string; href: string; icon: ReactNode; label: string; count: number }[]; value: string }) {
  const { track, pill, lens } = useGlassPill<HTMLElement>(value);
  return (
    <nav ref={track} aria-label="Seções do perfil" className="glass-track mt-4 grid gap-1">
      <GlassPill pill={pill} lens={lens} />
      {items.map((t) => {
        const on = t.key === value;
        return (
          <Link
            key={t.key}
            href={t.href}
            scroll={false}
            draggable={false}
            data-glass={t.key}
            data-on={on}
            aria-current={on ? "page" : undefined}
            className={cn("relative z-10 flex h-10 items-center gap-3 rounded-full px-3.5 text-[14.5px] transition-colors [&_svg]:size-[17px]", on ? "font-medium text-ink" : "text-fg hover:text-ink")}
          >
            <span className={on ? "text-ink" : "text-fg-2"}>{t.icon}</span>
            <span className="flex-1">{t.label}</span>
            {t.count > 0 && <span className="text-[12px] tabular-nums text-fg-2">{t.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
