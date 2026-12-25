import Link from "next/link";
import { cn } from "@/lib/utils";

export type TagTab = { key: string; label: string; href: string; active: boolean };

/**
 * Abas em texto ("Explorar | Lanches | Pizza…"): a ativa vira uma pílula clara
 * flutuante, como as do fivebot. Server component: cada aba é um link.
 */
export function TagTabs({ tabs, label = "Filtrar", className }: { tabs: TagTab[]; label?: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn("no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 py-1.5 sm:mx-0 sm:px-0", className)}>
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "true" : undefined}
          className={cn(
            "hit-y relative inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[13px] transition-[background-color,color,box-shadow] duration-200 sm:px-3.5 sm:text-[14.5px]",
            t.active ? "bg-card font-semibold text-ink shadow-float" : "text-fg-2 hover:text-ink",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
