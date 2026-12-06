"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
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
  children,
}: {
  groups: ShellNavGroup[];
  footer?: ReactNode;
  logoSuffix?: string;
  logoHref?: string;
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
          {g.title && <div className="eyebrow mb-1.5 px-3 !text-[10.5px] !text-fg-3">{g.title}</div>}
          {g.items.map((it) => {
            const active = isActive(it);
            return (
              <Link
                key={it.href}
                href={it.href}
                className={cn(
                  "group flex h-9 items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
                  active ? "bg-raised text-fg shadow-hi" : "text-fg-2 hover:bg-hover hover:text-fg",
                )}
              >
                <span className={cn(active ? "text-fg" : "text-fg-3 group-hover:text-fg-2")}>{it.icon}</span>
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
    <div className="min-h-dvh bg-[#070707] lg:p-2.5">
      {/* topo mobile */}
      <div className="glass sticky top-0 z-40 flex h-14 items-center justify-between border-b-[.5px] border-line px-4 lg:hidden">
        <Logo href={logoHref} suffix={logoSuffix} />
        <button
          onClick={() => setOpen((v) => !v)}
          className="grid size-10 place-items-center rounded-full text-fg-2 hover:bg-hover"
          aria-label="Abrir menu"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* gaveta mobile */}
      {open && (
        <div className="fixed inset-0 z-30 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <aside
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-y-0 left-0 flex w-[280px] flex-col gap-6 overflow-y-auto border-r-[.5px] border-line bg-card px-3 pb-4 pt-20 animate-fade-up"
          >
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </aside>
        </div>
      )}

      <div className="flex min-h-[calc(100dvh-20px)] overflow-hidden lg:rounded-[22px] lg:border-[.5px] lg:border-line lg:bg-bg lg:shadow-pop">
        {/* sidebar desktop */}
        <aside className="hidden w-[232px] shrink-0 border-r-[.5px] border-line bg-[#0E0E0D] lg:block">
          <div className="no-scrollbar sticky top-2.5 flex max-h-[calc(100dvh-20px)] flex-col gap-6 overflow-y-auto px-3 py-5">
            <div className="px-2">
              <Logo href={logoHref} suffix={logoSuffix} />
            </div>
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</div>
        </main>
      </div>
    </div>
  );
}

/** Rodapé com o usuário (como "Ana · Perfil e configurações") */
export function ShellUser({ name, subtitle, href }: { name: string; subtitle: string; href?: string }) {
  const content = (
    <div className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-hover">
      <span className="relative grid size-8 place-items-center rounded-full bg-sunken font-display text-[13px] font-bold">
        {name.slice(0, 1).toUpperCase()}
        <i className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-[#0E0E0D] bg-amber" />
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className="truncate text-[13px] font-semibold">{name}</b>
        <small className="truncate text-[11.5px] text-fg-3">{subtitle}</small>
      </span>
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}
