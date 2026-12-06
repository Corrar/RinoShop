"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Heart, House, Search, TicketPercent, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AccountLinks, Avatar, type SiteUser } from "./user-menu";

/** Barra de abas fixa no rodapé (somente celular) */
export function MobileTabBar({ user }: { user: SiteUser }) {
  const pathname = usePathname();
  const [sheetAt, setSheetAt] = useState<string | null>(null);
  const sheet = sheetAt === pathname;

  const tabs = [
    { href: "/", label: "Início", icon: House, active: pathname === "/" },
    {
      href: "/buscar",
      label: "Buscar",
      icon: Search,
      active: pathname.startsWith("/buscar") || pathname.startsWith("/categoria"),
    },
    { href: "/cupons", label: "Cupons", icon: TicketPercent, active: pathname.startsWith("/cupons") },
    { href: "/favoritos", label: "Favoritos", icon: Heart, active: pathname.startsWith("/favoritos") },
  ];

  const tabClass = (active: boolean) =>
    cn(
      "group relative flex flex-1 flex-col items-center justify-center gap-[3px] text-[10.5px] font-medium transition-colors",
      active ? "text-fg" : "text-fg-3 hover:text-fg-2",
    );
  /** pílula atrás do ícone (indicador ativo) */
  const pill = (active: boolean) =>
    cn(
      "grid h-8 w-14 place-items-center rounded-full transition-[background-color,transform] duration-300 ease-spring group-active:scale-90 motion-reduce:transition-none",
      active ? "bg-coral/15 text-coral" : "bg-transparent",
    );

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t-[.5px] border-line bg-[#111110]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 md:hidden"
        aria-label="Navegação principal"
      >
        <div className="flex h-[62px] items-stretch px-1">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} className={tabClass(t.active)} aria-current={t.active ? "page" : undefined}>
              <span className={pill(t.active)}>
                <t.icon
                  className={cn("size-[21px]", t.active && "fill-coral/20")}
                  strokeWidth={t.active ? 2.3 : 1.8}
                />
              </span>
              <span className={cn(t.active && "font-semibold")}>{t.label}</span>
            </Link>
          ))}
          {user ? (
            <button type="button" onClick={() => setSheetAt(pathname)} className={tabClass(sheet)}>
              <span className={pill(sheet)}>
                <Avatar name={user.name} className="size-[24px] text-[11px]" />
              </span>
              Conta
            </button>
          ) : (
            <Link href="/entrar" className={tabClass(pathname.startsWith("/entrar"))}>
              <span className={pill(pathname.startsWith("/entrar"))}>
                <User className="size-[21px]" strokeWidth={1.8} />
              </span>
              Conta
            </Link>
          )}
        </div>
      </nav>

      {sheet && user && (
        <div className="fixed inset-0 z-50 md:hidden" onClick={() => setSheetAt(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 rounded-t-[28px] border-t-[.5px] border-line-2 bg-card px-3 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3 shadow-pop animate-fade-up [animation-duration:.3s]"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-2" />
            <div className="flex items-center gap-3 px-3 pb-3">
              <Avatar name={user.name} className="size-11 text-[16px]" />
              <div className="grid min-w-0 flex-1 leading-tight">
                <b className="truncate text-[15px] font-semibold">{user.name}</b>
                <span className="truncate text-[12.5px] text-fg-3">{user.email}</span>
              </div>
              <button
                type="button"
                onClick={() => setSheetAt(null)}
                className="grid size-9 place-items-center rounded-full bg-sunken text-fg-2"
                aria-label="Fechar"
              >
                <X className="size-4" />
              </button>
            </div>
            <AccountLinks user={user} onNavigate={() => setSheetAt(null)} />
          </div>
        </div>
      )}
    </>
  );
}
