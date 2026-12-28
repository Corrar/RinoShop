import Link from "next/link";
import { cn } from "@/lib/utils";

export type SegmentItem = { label: string; href?: string; value?: string; active?: boolean; count?: number };

/**
 * Abas em pílula (igual "Conversas | Pipeline | Canais" / "7 dias | 30 dias").
 * Server-friendly: cada item é um link. Para estado client-side use SegmentedButtons.
 * `replace`: filtro da mesma tela, que não conta como página nova para o Voltar.
 */
export function Segmented({ items, className, size = "md", replace }: { items: SegmentItem[]; className?: string; size?: "sm" | "md"; replace?: boolean }) {
  return (
    <nav
      className={cn(
        "no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-sunken p-1",
        className,
      )}
    >
      {items.map((it) => (
        <Link
          key={it.label}
          href={it.href ?? "#"}
          scroll={false}
          replace={replace}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full whitespace-nowrap font-medium transition-colors",
            size === "sm" ? "h-7 px-3 text-xs" : "h-8 px-3.5 text-[13px]",
            it.active ? "bg-card text-ink shadow-[0_1px_3px_rgb(0_0_0/.12)]" : "text-fg-2 hover:text-ink",
          )}
          aria-current={it.active ? "page" : undefined}
        >
          {it.label}
          {it.count != null && <span className="font-mono text-[10.5px] text-fg-3">{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
