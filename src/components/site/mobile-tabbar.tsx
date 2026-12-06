"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Search, TicketPercent, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { HomeTabIcon } from "./icons";
import { Avatar, type SiteUser } from "./user-menu";

/** Barra de abas fixa no rodapé (somente celular), no estilo do iFood */
export function MobileTabBar({ user }: { user: SiteUser }) {
  const pathname = usePathname();

  // a página da loja tem a barra "Ver sacola" no lugar (como no iFood)
  if (pathname.startsWith("/loja/")) return null;

  const tabClass = (active: boolean) =>
    cn(
      "relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors active:opacity-70",
      active ? "font-medium text-ink" : "text-fg-2",
    );
  const icon = (active: boolean) => cn("size-6", active ? "text-ink" : "text-fg-2");
  const profileActive = pathname.startsWith("/perfil") || pathname.startsWith("/entrar") || pathname.startsWith("/cadastro");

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
            <Link href="/perfil" className={tabClass(profileActive)} aria-current={profileActive ? "page" : undefined}>
              <Avatar name={user.name} className={cn("size-6 text-[11px]", profileActive && "ring-2 ring-ink")} />
              Perfil
            </Link>
          ) : (
            <Link href="/entrar" className={tabClass(profileActive)}>
              <User className={cn(icon(profileActive), profileActive && "fill-current")} strokeWidth={profileActive ? 2 : 1.6} />
              Perfil
            </Link>
          )}
        </div>
      </nav>
    </>
  );
}
