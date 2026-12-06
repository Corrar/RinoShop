"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Heart, LayoutDashboard, LogOut, Shield, TicketPercent } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { cn } from "@/lib/utils";

export type SiteUser = { name: string; email: string; role: string } | null;

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-full bg-lavender font-display text-[13px] font-bold text-ink shadow-[inset_0_1px_0_rgb(255_255_255/.5)]",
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
    "flex h-11 items-center gap-3 rounded-2xl px-3 text-[14px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg [&_svg]:size-4";
  return (
    <div className="grid gap-0.5">
      {user.role === "MERCHANT" && (
        <Link href="/painel" className={cn(item, "text-fg")} onClick={onNavigate}>
          <LayoutDashboard className="text-amber" /> Minha loja
        </Link>
      )}
      {user.role === "ADMIN" && (
        <Link href="/admin" className={cn(item, "text-fg")} onClick={onNavigate}>
          <Shield className="text-lavender" /> Admin
        </Link>
      )}
      <Link href="/favoritos" className={item} onClick={onNavigate}>
        <Heart /> Favoritos
      </Link>
      <Link href="/cupons" className={item} onClick={onNavigate}>
        <TicketPercent /> Cupons
      </Link>
      <form action={logout}>
        <button type="submit" className={cn(item, "w-full text-danger hover:text-danger")}>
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
          className="inline-flex h-9 items-center rounded-full px-3.5 text-[13.5px] font-semibold text-fg-2 transition-colors hover:bg-hover hover:text-fg"
        >
          Entrar
        </Link>
        <Link
          href="/cadastro"
          className="inline-flex h-9 items-center rounded-full bg-fg px-4 text-[13.5px] font-semibold text-ink shadow-key transition-transform duration-200 ease-spring hover:-translate-y-px"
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
          "flex h-10 items-center gap-2 rounded-full border-[.5px] border-line-2 bg-sunken pl-1 pr-3 text-[13.5px] font-semibold transition-colors hover:bg-raised",
          open && "bg-raised",
        )}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar name={user.name} />
        <span className="max-w-[120px] truncate">{first}</span>
        <ChevronDown className={cn("size-3.5 text-fg-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 rounded-[22px] border-[.5px] border-line-2 bg-card p-2 shadow-pop animate-fade-up [animation-duration:.25s]"
        >
          <div className="flex items-center gap-3 px-3 pb-3 pt-2">
            <Avatar name={user.name} className="size-10 text-[15px]" />
            <div className="grid min-w-0 leading-tight">
              <b className="truncate text-[14px] font-semibold">{user.name}</b>
              <span className="truncate text-[12px] text-fg-3">{user.email}</span>
            </div>
          </div>
          <div className="mb-1 border-t-[.5px] border-line" />
          <AccountLinks user={user} onNavigate={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
