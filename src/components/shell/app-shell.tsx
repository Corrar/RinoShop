"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, MoreHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";

export type ShellNavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  /** marca ativo apenas quando o caminho é exatamente igual */
  exact?: boolean;
  badge?: string | number;
};

export type ShellNavGroup = { title?: string; items: ShellNavItem[] };

/**
 * Layout de painel no estilo do app fivebot: sidebar escura à esquerda,
 * conteúdo em um "palco" arredondado. No celular vira barra superior + gaveta.
 */
export function AppShell({
  groups,
  footer,
  logoSuffix,
  logoHref = "/",
  top,
  tabs,
  children,
}: {
  groups: ShellNavGroup[];
  footer?: ReactNode;
  logoSuffix?: string;
  logoHref?: string;
  /** bloco logo abaixo da marca (ex.: cartão da loja com o status) — sidebar e gaveta */
  top?: ReactNode;
  /** abas fixas no rodapé do celular (a última vira "Mais", que abre a gaveta) */
  tabs?: ShellNavItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  // a gaveta fica aberta apenas para a rota em que foi aberta (fecha ao navegar)
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (v: boolean | ((p: boolean) => boolean)) =>
    setOpenAt((typeof v === "function" ? v(open) : v) ? pathname : null);

  const isActive = (it: ShellNavItem) =>
    it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");

  const nav = (
    <nav className="grid gap-5">
      {groups.map((g, gi) => (
        <div key={gi} className="grid gap-0.5">
          {g.title && <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[.06em] text-fg-3">{g.title}</div>}
          {g.items.map((it) => {
            const active = isActive(it);
            return (
              <Link
                key={it.href}
                href={it.href}
                className={cn(
                  "group flex h-9 items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
                  active ? "bg-coral-soft text-coral" : "text-fg hover:bg-hover hover:text-ink",
                )}
              >
                <span className={cn(active ? "text-coral" : "text-fg-2 group-hover:text-fg")}>{it.icon}</span>
                <span className="truncate">{it.label}</span>
                {it.badge != null && it.badge !== 0 && (
                  <span className="ml-auto rounded-full bg-coral px-1.5 py-px font-mono text-[10px] font-medium text-white">
                    {it.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-sunken">
      {/* topo mobile */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
        <Logo href={logoHref} suffix={logoSuffix} />
        <button
          onClick={() => setOpen((v) => !v)}
          className={cn("grid size-10 place-items-center rounded-full text-fg-2 hover:bg-hover", tabs && "hidden")}
          aria-label="Abrir menu"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* gaveta mobile */}
      {open && (
        <div className="fixed inset-0 z-30 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "absolute inset-y-0 left-0 flex w-[280px] flex-col gap-6 overflow-y-auto border-r border-line bg-white px-3 pt-20 animate-fade-up",
              tabs ? "pb-[calc(76px+env(safe-area-inset-bottom))]" : "pb-4",
            )}
          >
            {top}
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </aside>
        </div>
      )}

      <div className="flex min-h-dvh overflow-clip bg-sunken">
        {/* sidebar desktop */}
        <aside className="hidden w-[240px] shrink-0 border-r border-line bg-white lg:block">
          <div className="no-scrollbar sticky top-0 flex max-h-dvh flex-col gap-6 overflow-y-auto px-3 py-5">
            <div className="px-2">
              <Logo href={logoHref} suffix={logoSuffix} />
            </div>
            {top}
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-x-hidden">
          <div
            className={cn(
              "mx-auto w-full max-w-[1180px] px-4 pt-6 sm:px-6 lg:px-10 lg:py-10",
              tabs ? "pb-[calc(84px+env(safe-area-inset-bottom))]" : "pb-6",
            )}
          >
            {children}
          </div>
        </main>
      </div>

      {tabs && (
        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
          aria-label="Navegação do painel"
        >
          <div className="flex h-[60px] items-stretch">
            {tabs.map((it) => {
              const active = !open && isActive(it);
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors active:opacity-70 [&_svg]:size-[22px]",
                    active ? "font-semibold text-coral" : "text-fg-2",
                  )}
                >
                  <span className="relative">
                    {it.icon}
                    {it.badge != null && it.badge !== 0 && (
                      <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full border-2 border-white bg-coral px-1 text-[9px] font-bold leading-none text-white">
                        {it.badge}
                      </span>
                    )}
                  </span>
                  {it.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors active:opacity-70 [&_svg]:size-[22px]",
                open ? "font-semibold text-coral" : "text-fg-2",
              )}
            >
              {open ? <X /> : <MoreHorizontal />}
              Mais
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}

/** Rodapé com o usuário (como "Ana · Perfil e configurações") */
export function ShellUser({ name, subtitle, href }: { name: string; subtitle: string; href?: string }) {
  const content = (
    <div className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-hover">
      <span className="relative grid size-8 place-items-center rounded-full bg-coral-soft text-[13px] font-bold text-coral">
        {name.slice(0, 1).toUpperCase()}
        <i className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-coral" />
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className="truncate text-[13px] font-semibold text-ink">{name}</b>
        <small className="truncate text-[11.5px] text-fg-3">{subtitle}</small>
      </span>
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}
