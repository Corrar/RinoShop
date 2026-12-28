"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Início", match: (p: string) => p === "/" },
  { href: "/buscar", label: "Busca", match: (p: string) => p.startsWith("/buscar") || p.startsWith("/categoria") },
  { href: "/cupons", label: "Cupons", match: (p: string) => p.startsWith("/cupons") },
  { href: "/pedidos", label: "Pedidos", match: (p: string) => p.startsWith("/pedidos") || p === "/agenda" },
];

/** Links do cabeçalho no tablet (no lg+ a navegação fica na barra lateral) */
export function HeaderNav() {
  const pathname = usePathname();
  return (
    <nav className="hidden shrink-0 items-center gap-1 md:flex lg:hidden" aria-label="Navegação principal">
      {LINKS.map((l) => {
        const on = l.match(pathname);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center rounded-full px-3 text-[14px] transition-colors",
              on ? "bg-card font-medium text-ink shadow-float" : "text-fg-2 hover:text-ink",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
