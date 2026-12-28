"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Heart, House, Plus, ReceiptText, Search, Smartphone, TicketPercent, UserRound } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { CategoryFigure } from "@/components/brand/category-figure";
import { useInstallState } from "@/components/pwa/pwa";
import { cn } from "@/lib/utils";
import { AccountLinks, Avatar, LoginLink, type SiteUser } from "./user-menu";

type SideCategory = { slug: string; name: string; icon: string | null };

const NAV = [
  { href: "/cupons", label: "Cupons", icon: TicketPercent },
  { href: "/pedidos", label: "Pedidos", icon: ReceiptText },
  { href: "/favoritos", label: "Favoritos", icon: Heart },
];

export const moreCategories = (rest: number) => `Mais ${rest} ${rest === 1 ? "categoria" : "categorias"}`;

const row = "flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] transition-colors";

/**
 * Barra lateral do site no desktop (lg+), no desenho do fivebot: marca e atalhos
 * no topo, navegação curta, "Início" e a lista das categorias (emoji + nome),
 * e o usuário no rodapé. A lista rola com barra fina e um degradê embaixo,
 * para ficar claro que há mais categorias abaixo do "Entrar".
 */
// cabem sem rolar numa tela de notebook; o resto abre em "Mais categorias"
const FIRST = 9;

export function SiteSidebar({ user, categories }: { user: SiteUser; categories: SideCategory[] }) {
  const pathname = usePathname();
  const { standalone } = useInstallState();
  const [more, setMore] = useState(false);
  const hiddenActive = categories.slice(FIRST).some((c) => pathname === `/categoria/${c.slug}`);
  const expanded = more || hiddenActive;
  const shown = expanded ? categories : categories.slice(0, FIRST);
  const rest = categories.length - FIRST;

  return (
    <aside
      aria-label="Menu lateral"
      className="fixed inset-y-0 left-0 z-40 hidden w-[232px] flex-col bg-side lg:flex"
    >
      <div className="flex h-[72px] shrink-0 items-center justify-between pl-[18px] pr-3">
        <Logo compact />
        <div className="flex items-center">
          {!standalone && (
            <Link href="/baixar" title="Baixe o app" aria-label="Baixe o app" className="grid size-8 place-items-center rounded-[9px] text-fg-2 transition-colors hover:bg-hover hover:text-ink">
              <Smartphone className="size-[17px]" strokeWidth={1.8} />
            </Link>
          )}
          <Link href="/buscar" title="Buscar" aria-label="Buscar" className="grid size-8 place-items-center rounded-[9px] text-fg-2 transition-colors hover:bg-hover hover:text-ink">
            <Search className="size-[17px]" strokeWidth={1.9} />
          </Link>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="thin-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-8">
        <nav aria-label="Navegação principal" className="grid gap-px">
          {NAV.map((n) => {
            // a agenda é a de Pedidos vista em calendário
            const on = pathname.startsWith(n.href) || (n.href === "/pedidos" && pathname === "/agenda");
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={cn(row, on ? "bg-raised text-ink" : "text-fg hover:bg-hover hover:text-ink")}
              >
                <n.icon className="size-[17px] shrink-0 text-fg-2" strokeWidth={1.8} />
                {n.label}
              </Link>
            );
          })}
        </nav>

        {/* "Início" = a "sala" principal */}
        <div className="mt-5 flex items-center gap-1">
          <Link
            href="/"
            aria-current={pathname === "/" ? "page" : undefined}
            className={cn(
              row,
              "h-[34px] min-w-0 flex-1 gap-2 font-medium",
              pathname === "/" ? "bg-raised text-ink" : "text-fg hover:bg-hover hover:text-ink",
            )}
          >
            <House className="size-[17px] shrink-0 text-fg-2" strokeWidth={1.8} />
            <span className="truncate">Início</span>
          </Link>
          <Link
            href="/cadastro/empresa"
            title="Cadastre sua loja"
            aria-label="Cadastre sua loja"
            className="grid size-7 shrink-0 place-items-center rounded-[8px] text-fg-3 transition-colors hover:bg-hover hover:text-fg"
          >
            <Plus className="size-4" strokeWidth={1.8} />
          </Link>
        </div>

        <nav aria-label="Categorias" id="side-categorias" className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-px">
          {shown.map((c) => {
            const href = `/categoria/${c.slug}`;
            const on = pathname === href;
            return (
              <Link
                key={c.slug}
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "group flex h-[42px] items-center gap-2.5 rounded-[10px] px-2 transition-colors",
                  on ? "bg-raised" : "hover:bg-hover",
                )}
              >
                <span aria-hidden className="shrink-0 text-[30px] leading-none transition-transform duration-300 ease-spring group-hover:-rotate-6 group-hover:scale-110">
                  <CategoryFigure category={c} />
                </span>
                <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{c.name}</span>
              </Link>
            );
          })}
          {rest > 0 && !hiddenActive && (
            <button
              type="button"
              onClick={() => setMore((v) => !v)}
              aria-expanded={expanded}
              aria-controls="side-categorias"
              className="flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink"
            >
              <ChevronDown className={cn("size-4 transition-transform duration-200", expanded && "rotate-180")} strokeWidth={2} />
              {expanded ? "Menos categorias" : moreCategories(rest)}
            </button>
          )}
        </nav>
      </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-side to-transparent" />
      </div>

      <SidebarUser user={user} />
    </aside>
  );
}

/** Rodapé: "Ana · Perfil e configurações" (abre o menu da conta para cima) */
function SidebarUser({ user }: { user: SiteUser }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const [openAt, setOpenAt] = useState<string | null>(null);
  // trocou de página: fecha de vez (guardado, o menu abriria sozinho na volta para cá)
  if (openAt !== null && openAt !== pathname) setOpenAt(null);
  const open = openAt === pathname;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpenAt(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const box = "flex w-full items-center gap-2.5 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-hover";

  if (!user) {
    return (
      <div className="shrink-0 px-3 pb-3 pt-1">
        <LoginLink className={box}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-fg-2">
            <UserRound className="size-4" strokeWidth={2} />
          </span>
          <span className="grid min-w-0 leading-tight">
            <b className="truncate text-[14px] font-semibold text-ink">Entrar</b>
            <small className="truncate text-[12px] text-fg-2">ou criar sua conta grátis</small>
          </span>
        </LoginLink>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative shrink-0 px-3 pb-3 pt-1">
      {open && (
        <div role="menu" className="absolute inset-x-3 bottom-full z-50 mb-1 rounded-[16px] bg-card p-1.5 shadow-pop animate-fade-up [animation-duration:.2s]">
          <AccountLinks user={user} onNavigate={() => setOpenAt(null)} />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpenAt(open ? null : pathname)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(box, open && "bg-hover")}
      >
        <span className="relative shrink-0">
          <Avatar name={user.name} />
          <i aria-hidden className="absolute -right-px -top-px size-2.5 rounded-full border-2 border-side bg-[#C9772B]" />
        </span>
        <span className="grid min-w-0 leading-tight">
          <b className="truncate text-[14px] font-semibold text-ink">{user.name.split(" ")[0]}</b>
          <small className="truncate text-[12px] text-fg-2">Perfil e configurações</small>
        </span>
      </button>
    </div>
  );
}
