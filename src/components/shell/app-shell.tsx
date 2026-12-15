"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
 * Layout de painel (referência fivebot): barra lateral cinza à esquerda,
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

  const drawerRef = useRef<HTMLElement>(null);
  // gaveta aberta: foco no primeiro item, Esc fecha e devolve o foco para quem abriu
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    drawerRef.current?.querySelector<HTMLElement>("a[href], button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenAt(null);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open]);
  const isActive = (it: ShellNavItem) =>
    it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");

  const nav = (
    <nav className="grid gap-5">
      {groups.map((g, gi) => (
        <div key={gi} className="grid gap-0.5">
          {g.title && <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-[.09em] text-fg-3">{g.title}</div>}
          {g.items.map((it) => {
            const active = isActive(it);
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex h-10 items-center gap-3 rounded-[12px] px-3 text-[14px] transition-colors [&_svg]:size-[18px] [&_svg]:shrink-0",
                  active ? "bg-card font-semibold text-ink shadow-[0_1px_2px_rgb(0_0_0/.06)]" : "text-fg hover:bg-hover hover:text-ink",
                )}
              >
                <span className={cn(active ? "text-brand" : "text-fg-2 group-hover:text-ink")}>{it.icon}</span>
                <span className="truncate">{it.label}</span>
                {it.badge != null && it.badge !== 0 && (
                  <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold tabular-nums leading-none text-white">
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
    <div className="min-h-dvh bg-bg">
      <a
        href="#conteudo"
        className="sr-only z-[60] rounded-full bg-ink px-4 py-2 text-[14px] font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Pular para o conteúdo
      </a>
      {/* topo mobile */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between bg-bg/90 px-4 backdrop-blur-md lg:hidden">
        <Logo href={logoHref} suffix={logoSuffix} />
        <button
          onClick={() => setOpen((v) => !v)}
          className={cn("grid size-10 place-items-center rounded-full text-fg-2 hover:bg-hover", tabs && "hidden")}
          aria-label="Abrir menu"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* gaveta mobile: sempre montada, desliza para dentro e para fora (fechada fica inerte) */}
      <div className={cn("fixed inset-0 z-30 lg:hidden", !open && "pointer-events-none")} inert={!open} aria-hidden={!open}>
        <div
          onClick={() => setOpen(false)}
          className={cn(
            "absolute inset-0 bg-black/40 transition-opacity duration-200 ease-out",
            open ? "opacity-100" : "opacity-0",
          )}
        />
        <aside
          ref={drawerRef}
          aria-label="Menu"
          className={cn(
            "absolute inset-y-0 left-0 flex w-[280px] flex-col gap-6 overflow-y-auto bg-side px-3 pt-20 shadow-[8px_0_24px_rgb(0_0_0/.08)]",
            "transition-transform duration-[260ms] ease-[cubic-bezier(.22,1,.36,1)]",
            open ? "translate-x-0" : "-translate-x-full shadow-none",
            tabs ? "pb-[calc(76px+env(safe-area-inset-bottom))]" : "pb-4",
          )}
        >
          {top}
          {nav}
          {footer && <div className="mt-auto">{footer}</div>}
        </aside>
      </div>

      {/* com a gaveta aberta, o Tab não vai para a página de trás */}
      <div className="flex min-h-dvh overflow-clip bg-bg" inert={open}>
        {/* sidebar desktop */}
        <aside className="hidden w-[240px] shrink-0 bg-side lg:block">
          <div className="sticky top-0 flex max-h-dvh flex-col gap-6 overflow-y-auto px-3 py-5 [scrollbar-width:thin]">
            <div className="px-2">
              <Logo href={logoHref} suffix={logoSuffix} compact />
            </div>
            {top}
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </div>
        </aside>

        <main id="conteudo" tabIndex={-1} className="min-w-0 flex-1 overflow-x-clip outline-none">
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
          className="fixed inset-x-0 bottom-0 z-40 bg-bg/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_var(--color-line)] backdrop-blur-md lg:hidden"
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
                    active ? "font-semibold text-ink" : "text-fg-2",
                  )}
                >
                  <span className="relative">
                    {it.icon}
                    {it.badge != null && it.badge !== 0 && (
                      <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full border-2 border-bg bg-coral px-1 text-[10px] font-bold leading-none text-white">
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
                open ? "font-semibold text-ink" : "text-fg-2",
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

/** Rodapé com o usuário (nome + atalho da conta) e, opcional, uma ação à direita (ex.: sair) */
export function ShellUser({
  name,
  subtitle,
  href,
  trailing,
}: {
  name: string;
  subtitle: string;
  href?: string;
  trailing?: ReactNode;
}) {
  const content = (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-semibold text-white">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className="truncate text-[13px] font-semibold text-ink">{name}</b>
        <small className="truncate text-[11.5px] text-fg-2">{subtitle}</small>
      </span>
    </>
  );
  const box = "flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] px-2 py-2 transition-colors";
  return (
    <div className="flex items-center gap-1">
      {href ? (
        <Link href={href} className={cn(box, "hover:bg-hover")}>
          {content}
        </Link>
      ) : (
        <div className={box}>{content}</div>
      )}
      {trailing}
    </div>
  );
}
