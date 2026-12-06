"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Heart, Search, TicketPercent, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { HomeTabIcon } from "./icons";
import { AccountLinks, Avatar, type SiteUser } from "./user-menu";

/** Barra de abas fixa no rodapé (somente celular), no estilo do iFood */
export function MobileTabBar({ user }: { user: SiteUser }) {
  const pathname = usePathname();
  const [sheetAt, setSheetAt] = useState<string | null>(null);
  const sheet = sheetAt === pathname;

  // a página da loja tem a barra "Ver sacola" no lugar (como no iFood)
  if (pathname.startsWith("/loja/")) return null;

  const tabClass = (active: boolean) =>
    cn(
      "relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors active:opacity-70",
      active ? "font-medium text-ink" : "text-fg-2",
    );
  const icon = (active: boolean) => cn("size-6", active ? "text-ink" : "text-fg-2");
  const profileActive = pathname.startsWith("/entrar") || pathname.startsWith("/cadastro") || sheet;

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Navegação principal"
      >
        <div className="flex h-[58px] items-stretch">
          <Link href="/" className={tabClass(pathname === "/")} aria-current={pathname === "/" ? "page" : undefined}>
            <HomeTabIcon active={pathname === "/"} className={icon(pathname === "/")} />
            Início
          </Link>
          {(() => {
            const on = pathname.startsWith("/buscar") || pathname.startsWith("/categoria");
            return (
              <Link href="/buscar" className={tabClass(on)} aria-current={on ? "page" : undefined}>
                <Search className={icon(on)} strokeWidth={on ? 2.6 : 1.7} />
                Busca
              </Link>
            );
          })()}
          {(() => {
            const on = pathname.startsWith("/cupons");
            return (
              <Link href="/cupons" className={tabClass(on)} aria-current={on ? "page" : undefined}>
                <TicketPercent className={icon(on)} strokeWidth={on ? 2.3 : 1.6} />
                Cupons
              </Link>
            );
          })()}
          {(() => {
            const on = pathname.startsWith("/favoritos");
            return (
              <Link href="/favoritos" className={tabClass(on)} aria-current={on ? "page" : undefined}>
                <Heart className={cn(icon(on), on && "fill-current")} strokeWidth={on ? 2 : 1.6} />
                Favoritos
              </Link>
            );
          })()}
          {user ? (
            <button type="button" onClick={() => setSheetAt(pathname)} className={tabClass(profileActive)}>
              <Avatar name={user.name} className="size-6 text-[11px]" />
              Perfil
            </button>
          ) : (
            <Link href="/entrar" className={tabClass(profileActive)}>
              <User className={cn(icon(profileActive), profileActive && "fill-current")} strokeWidth={profileActive ? 2 : 1.6} />
              Perfil
            </Link>
          )}
        </div>
      </nav>

      {sheet && user && (
        <div className="fixed inset-0 z-50 md:hidden" onClick={() => setSheetAt(null)}>
          <div className="absolute inset-0 bg-black/45" />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 rounded-t-[16px] bg-card px-3 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3 shadow-pop animate-fade-up [animation-duration:.3s]"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-2" />
            <div className="flex items-center gap-3 px-3 pb-3">
              <Avatar name={user.name} className="size-11 text-[16px]" />
              <div className="grid min-w-0 flex-1 leading-tight">
                <b className="truncate text-[16px] font-semibold text-ink">{user.name}</b>
                <span className="truncate text-[13px] text-fg-2">{user.email}</span>
              </div>
              <button
                type="button"
                onClick={() => setSheetAt(null)}
                className="grid size-9 place-items-center rounded-full text-coral hover:bg-coral-soft"
                aria-label="Fechar"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="mb-1 border-t border-line" />
            <AccountLinks user={user} onNavigate={() => setSheetAt(null)} />
          </div>
        </div>
      )}
    </>
  );
}
