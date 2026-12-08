"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Heart, LayoutDashboard, LogOut, ReceiptText, Shield, Smartphone, TicketPercent, UserRound } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { cn } from "@/lib/utils";

export type SiteUser = { name: string; email: string; role: string } | null;

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-full bg-coral-soft text-[13px] font-semibold text-coral",
        className,
      )}
    >
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Links da conta (usados no menu do desktop e na gaveta do celular) */
export function AccountLinks({ user, onNavigate }: { user: NonNullable<SiteUser>; onNavigate?: () => void }) {
  const item =
    "flex h-12 items-center gap-3 rounded-[8px] px-3 text-[15px] text-fg transition-colors hover:bg-sunken hover:text-ink [&_svg]:size-5 [&_svg]:text-fg-2";
  return (
    <div className="grid gap-0.5">
      <Link href="/perfil" className={item} onClick={onNavigate}>
        <UserRound /> Meu perfil
      </Link>
      {user.role === "MERCHANT" && (
        <Link href="/painel" className={cn(item, "text-fg")} onClick={onNavigate}>
          <LayoutDashboard /> Minha loja
        </Link>
      )}
      {user.role === "ADMIN" && (
        <Link href="/admin" className={cn(item, "text-fg")} onClick={onNavigate}>
          <Shield /> Admin
        </Link>
      )}
      <Link href="/pedidos" className={item} onClick={onNavigate}>
        <ReceiptText /> Meus pedidos
      </Link>
      <Link href="/favoritos" className={item} onClick={onNavigate}>
        <Heart /> Favoritos
      </Link>
      <Link href="/cupons" className={item} onClick={onNavigate}>
        <TicketPercent /> Cupons
      </Link>
      <Link href="/baixar" className={item} onClick={onNavigate}>
        <Smartphone /> Baixe o app
      </Link>
      <form action={logout}>
        <button type="submit" className={cn(item, "w-full text-coral hover:text-coral [&_svg]:!text-coral")}>
          <LogOut /> Sair
        </button>
      </form>
    </div>
  );
}

export function UserMenu({ user }: { user: SiteUser }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState(pathname);
  if (open && openedAt !== pathname) {
    setOpen(false);
    setOpenedAt(pathname);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) {
    const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
    return (
      <div className="flex items-center gap-1.5">
        <Link
          href={`/entrar${next}`}
          className="inline-flex h-10 items-center rounded-[8px] px-3.5 text-[14px] font-medium text-coral transition-colors hover:bg-coral-soft"
        >
          Entrar
        </Link>
        <Link
          href="/cadastro"
          className="hidden h-10 items-center rounded-[8px] bg-coral px-4 text-[14px] font-semibold text-white transition-[filter] hover:brightness-95 lg:inline-flex"
        >
          Cadastrar
        </Link>
      </div>
    );
  }

  const first = user.name.split(" ")[0];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpenedAt(pathname);
          setOpen((v) => !v);
        }}
        className={cn(
          "flex h-10 items-center gap-2 rounded-full pl-1 pr-2.5 text-[14px] font-medium text-ink transition-colors hover:bg-sunken",
          open && "bg-sunken",
        )}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar name={user.name} />
        <span className="max-w-[120px] truncate">{first}</span>
        <ChevronDown className={cn("size-4 text-coral transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 rounded-[12px] border border-line bg-card p-2 shadow-pop animate-fade-up [animation-duration:.2s]"
        >
          <div className="flex items-center gap-3 px-3 pb-3 pt-2">
            <Avatar name={user.name} className="size-10 text-[15px]" />
            <div className="grid min-w-0 leading-tight">
              <b className="truncate text-[14px] font-semibold text-ink">{user.name}</b>
              <span className="truncate text-[12px] text-fg-2">{user.email}</span>
            </div>
          </div>
          <div className="mb-1 border-t border-line" />
          <AccountLinks user={user} onNavigate={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
