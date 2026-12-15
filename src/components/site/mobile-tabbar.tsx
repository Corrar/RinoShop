"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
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
 * Barra de abas fixa no rodapé (somente celular), no estilo do iFood: ícones de
 * linha, a aba ativa em preto com um "pulinho" e um traço escuro que desliza
 * até ela.
 */
export function MobileTabBar({ user }: { user: SiteUser }) {
  const realPath = usePathname();
  // a aba tocada acende na hora; volta a seguir a URL quando a navegação termina
  const [tap, setTap] = useState<{ from: string; to: string | null }>({ from: realPath, to: null });
  if (tap.from !== realPath) setTap({ from: realPath, to: null });
  const pathname = tap.to ?? realPath;

  // a página da loja tem a barra "Ver sacola" no lugar (como no iFood)
  if (realPath.startsWith("/loja/")) return null;

  const iconCls = "size-[25px]";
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
      match: (p) => p.startsWith("/pedidos"),
      icon: (on) => <ReceiptLineIcon className={iconCls} strokeWidth={on ? 2.3 : 1.9} />,
    },
    {
      key: "profile",
      href: "/perfil",
      label: "Perfil",
      match: (p) => p.startsWith("/perfil") || p.startsWith("/favoritos") || p.startsWith("/entrar") || p.startsWith("/cadastro"),
      icon: (on) =>
        user ? (
          <Avatar name={user.name} className={cn("size-[25px] text-[11px] transition-shadow", on && "ring-2 ring-ink")} />
        ) : (
          <UserLineIcon className={iconCls} strokeWidth={on ? 2.3 : 1.9} />
        ),
    },
  ];
  const activeIndex = tabs.findIndex((t) => t.match(pathname));

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 bg-bg/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_var(--color-line)] backdrop-blur-md md:hidden"
      aria-label="Navegação principal"
    >
      <div className="relative flex h-[60px] items-stretch">
        {/* traço da aba ativa: desliza entre as abas */}
        <span
          aria-hidden
          className={cn(
            "absolute top-0 h-[3px] w-7 rounded-b-full bg-ink transition-[left,opacity] duration-500 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none",
            activeIndex < 0 && "opacity-0",
          )}
          style={{ left: `calc(${(Math.max(activeIndex, 0) + 0.5) * (100 / tabs.length)}% - 14px)` }}
        />
        {tabs.map((t) => {
          const on = t.match(pathname);
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={t.match(realPath) ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || t.match(realPath)) return;
                setTap({ from: realPath, to: t.href });
              }}
              className={cn(
                "press relative flex flex-1 flex-col items-center justify-center gap-[5px] text-[11px] leading-none transition-colors duration-200",
                on ? "font-semibold text-ink" : "text-fg-2",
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
      </div>
    </nav>
  );
}
