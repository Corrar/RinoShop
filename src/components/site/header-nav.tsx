"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useInstallState } from "@/components/pwa/pwa";

const LINKS = [
  { href: "/", label: "Início", match: (p: string) => p === "/" },
  { href: "/buscar", label: "Busca", match: (p: string) => p.startsWith("/buscar") || p.startsWith("/categoria") },
  { href: "/cupons", label: "Cupons", match: (p: string) => p.startsWith("/cupons") },
  { href: "/pedidos", label: "Pedidos", match: (p: string) => p.startsWith("/pedidos") },
  { href: "/baixar", label: "Baixe o app", match: (p: string) => p === "/baixar" },
];

/** Links do cabeçalho no desktop (ativo em vermelho, como no iFood web) */
export function HeaderNav() {
  const pathname = usePathname();
  // aberto como app instalado, o convite para baixar não faz sentido
  const { standalone } = useInstallState();
  return (
    <nav className="hidden shrink-0 items-center gap-4 md:flex lg:gap-5" aria-label="Navegação principal">
      {LINKS.filter((l) => !(standalone && l.href === "/baixar")).map((l) => {
        const on = l.match(pathname);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "text-[14px] transition-colors lg:text-[15px]",
              // no tablet falta espaço: o "Baixe o app" fica no menu e no rodapé
              l.href === "/baixar" && "max-lg:hidden",
              on ? "font-medium text-coral" : "text-fg-2 hover:text-ink",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
