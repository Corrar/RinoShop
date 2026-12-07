import Link from "next/link";
import { Emoji } from "@/components/brand/emoji";
import { cn } from "@/lib/utils";

export type FilterChip = { key: string; emoji: string; label: string; count: number; href: string; active: boolean };

/**
 * Filtros em pílula com ilustração e contagem (rolagem lateral no celular).
 * Filtros vazios somem, menos o primeiro ("Todos") e o que estiver ativo.
 */
export function FilterChips({ items, label }: { items: FilterChip[]; label: string }) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      {items.map((f, i) => {
        if (f.count === 0 && i > 0 && !f.active) return null;
        return (
          <Link
            key={f.key}
            href={f.href}
            aria-current={f.active ? "page" : undefined}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border pl-2 pr-3 text-[13px] font-semibold transition-colors",
              f.active ? "border-coral bg-coral-soft text-coral" : "border-line-2 bg-white text-fg hover:border-fg-3/40",
            )}
          >
            <Emoji char={f.emoji} className="text-[18px]" />
            {f.label}
            <span
              className={cn(
                "min-w-5 rounded-full px-1.5 text-center text-[11.5px] tabular-nums",
                f.active ? "bg-coral text-white" : "bg-sunken text-fg-2",
              )}
            >
              {f.count}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
