import Link from "next/link";
import { cn } from "@/lib/utils";

export type TagTab = { key: string; label: string; href: string; active: boolean };

/**
 * Abas sublinhadas no estilo iFood ("Explorar | Lanches | Pizza…"). Server
 * component: cada aba é um link; o traço vermelho cresce do centro quando a
 * aba fica ativa (o nó é o mesmo entre navegações, então a transição roda).
 */
export function TagTabs({ tabs, label = "Filtrar", className }: { tabs: TagTab[]; label?: string; className?: string }) {
  return (
    <nav
      aria-label={label}
      className={cn("no-scrollbar -mx-4 flex gap-5 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0", className)}
    >
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "true" : undefined}
          className={cn(
            "relative shrink-0 whitespace-nowrap pb-2.5 pt-3 text-[14.5px] transition-colors duration-200",
            "after:absolute after:inset-x-0 after:-bottom-px after:h-[2.5px] after:origin-center after:rounded-full after:bg-coral after:transition-transform after:duration-300 after:ease-[cubic-bezier(.22,1,.36,1)]",
            t.active ? "font-semibold text-ink after:scale-x-100" : "text-fg-2 after:scale-x-0 hover:text-fg",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
