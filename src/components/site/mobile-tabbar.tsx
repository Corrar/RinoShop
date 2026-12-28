"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { GlassPill, useGlassPill } from "@/components/ui/glass";
import { cn } from "@/lib/utils";
import { CouponLineIcon, HomeLineIcon, ReceiptLineIcon, SearchLineIcon, UserLineIcon } from "./icons";
import { Avatar, type SiteUser } from "./user-menu";

type Tab = {
  key: string;
  href: string;
  label: string;
  match: (p: string) => boolean;
  icon: (on: boolean) => React.ReactNode;
};

/**
 * Barra de abas do celular: vidro flutuante, ícones de linha e uma pílula que desliza até a aba
 * escolhida (a mesma do painel do lojista). Dá para arrastar a pílula de uma aba para outra.
 */
export function MobileTabBar({ user }: { user: SiteUser }) {
  const realPath = usePathname();
  // a aba tocada acende na hora; volta a seguir a URL quando a navegação termina
  const [tap, setTap] = useState<{ from: string; to: string | null }>({ from: realPath, to: null });
  if (tap.from !== realPath) setTap({ from: realPath, to: null });
  const pathname = tap.to ?? realPath;

  // a página da loja tem a barra "Ver sacola" no lugar (como no iFood)
  if (realPath.startsWith("/loja/")) return null;

  const iconCls = "size-5";
  const tabs: Tab[] = [
    { key: "home", href: "/", label: "Início", match: (p) => p === "/", icon: (on) => <HomeLineIcon className={iconCls} strokeWidth={on ? 2.3 : 1.9} /> },
    {
      key: "search",
      href: "/buscar",
      label: "Busca",
      match: (p) => p.startsWith("/buscar") || p.startsWith("/categoria"),
      icon: (on) => <SearchLineIcon className={iconCls} strokeWidth={on ? 2.4 : 1.9} />,
    },
    { key: "coupons", href: "/cupons", label: "Cupons", match: (p) => p.startsWith("/cupons"), icon: (on) => <CouponLineIcon className={iconCls} strokeWidth={on ? 2.3 : 1.9} /> },
    {
      key: "orders",
      href: "/pedidos",
      label: "Pedidos",
      match: (p) => p.startsWith("/pedidos") || p === "/agenda",
      icon: (on) => <ReceiptLineIcon className={iconCls} strokeWidth={on ? 2.3 : 1.9} />,
    },
    {
      key: "profile",
      href: "/perfil",
      label: "Perfil",
      match: (p) => p.startsWith("/perfil") || p.startsWith("/favoritos") || p.startsWith("/entrar") || p.startsWith("/cadastro"),
      icon: (on) =>
        user ? (
          <Avatar name={user.name} className={cn("size-[20px] text-[10px] transition-shadow", on && "ring-2 ring-ink")} />
        ) : (
          <UserLineIcon className={iconCls} strokeWidth={on ? 2.3 : 1.9} />
        ),
    },
  ];
  const active = tabs.find((t) => t.match(pathname))?.key ?? null;

  return (
    // barra de vidro solta da borda; o fundo da página esmaece embaixo dela
    <nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-bg from-35% to-transparent px-3.5 pb-[max(14px,env(safe-area-inset-bottom))] pt-6 md:hidden"
      aria-label="Navegação principal"
    >
      <GlassBar active={active}>
        {tabs.map((t) => {
          const on = t.key === active;
          return (
            <Link
              key={t.key}
              href={t.href}
              draggable={false}
              data-glass={t.key}
              data-on={on}
              aria-current={t.match(realPath) ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                // a aba da própria página apaga a que estava a caminho (a pessoa desistiu dela)
                setTap({ from: realPath, to: t.match(realPath) ? null : t.href });
              }}
              className={cn(
                "press relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-[2.5px] rounded-full text-[10.5px] leading-none tracking-[-0.01em] transition-colors duration-200",
                on ? "font-bold text-ink" : "font-medium text-fg-2",
              )}
            >
              {/* a key troca ao ativar: remonta e toca o "pulinho" */}
              <span key={on ? "on" : "off"} className={cn("grid place-items-center", on && "bump")}>
                {t.icon(on)}
              </span>
              {t.label}
            </Link>
          );
        })}
      </GlassBar>
    </nav>
  );
}

/** A trilha de vidro (componente à parte: a pílula só existe quando a barra está na tela) */
function GlassBar({ active, children }: { active: string | null; children: React.ReactNode }) {
  const { track, pill, lens, handlers } = useGlassPill<HTMLDivElement>(active);
  return (
    <div className="glass pointer-events-auto mx-auto h-[54px] max-w-[520px] rounded-full">
      <div ref={track} className="glass-track flex h-full items-stretch rounded-full p-[5px]" {...handlers}>
        <GlassPill pill={pill} lens={lens} />
        {children}
      </div>
    </div>
  );
}
