"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Início", match: (p: string) => p === "/" },
  { href: "/buscar", label: "Busca", match: (p: string) => p.startsWith("/buscar") || p.startsWith("/categoria") },
  { href: "/cupons", label: "Cupons", match: (p: string) => p.startsWith("/cupons") },
  { href: "/pedidos", label: "Pedidos", match: (p: string) => p.startsWith("/pedidos") },
  { href: "/favoritos", label: "Favoritos", match: (p: string) => p.startsWith("/favoritos") },
];

/** Links do cabeçalho no desktop (ativo em vermelho, como no iFood web) */
export function HeaderNav() {
  const pathname = usePathname();
  return (
    <nav className="hidden shrink-0 items-center gap-5 lg:flex" aria-label="Navegação principal">
      {LINKS.map((l) => {
        const on = l.match(pathname);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={cn("text-[15px] transition-colors", on ? "font-medium text-coral" : "text-fg-2 hover:text-ink")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
