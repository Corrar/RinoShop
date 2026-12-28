"use client";

import { LogoutForm } from "@/components/pwa/forget-saved-pages";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, Heart, LayoutDashboard, LogOut, ReceiptText, Shield, Smartphone, TicketPercent, UserRound } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { loginHref } from "@/app/(auth)/safe-next";
import { cn, initials } from "@/lib/utils";

/** store: mostra o atalho "Minha loja" (lojista, ou admin dono de uma loja como a de teste) */
export type SiteUser = { name: string; email: string; role: string; store?: boolean } | null;

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-full bg-raised text-[13px] font-semibold text-ink",
        className,
      )}
    >
      {initials(name)[0]}
    </span>
  );
}

/** "Entrar" que depois traz a pessoa de volta a esta mesma tela */
export function LoginLink({ className, children }: { className: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <Link
      href={loginHref(pathname)}
      className={className}
      // o "?…" é lido só no toque: a tela tira dele o que já usou (?pedido=) sem avisar o Next
      onNavigate={(e) => {
        if (!window.location.search) return;
        e.preventDefault();
        router.push(loginHref(pathname, window.location.search));
      }}
    >
      {children}
    </Link>
  );
}

/** Links da conta (usados no menu do desktop e na gaveta do celular) */
export function AccountLinks({ user, onNavigate }: { user: NonNullable<SiteUser>; onNavigate?: () => void }) {
  const item =
    "flex h-11 items-center gap-3 rounded-[10px] px-3 text-[14px] sm:text-[14.5px] text-fg transition-colors hover:bg-hover hover:text-ink [&_svg]:size-[17px] sm:[&_svg]:size-[18px] [&_svg]:text-fg-2";
  return (
    <div className="grid gap-0.5">
      <Link href="/perfil" className={item} onClick={onNavigate}>
        <UserRound /> Meu perfil
      </Link>
      {user.store && (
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
      <LogoutForm action={logout}>
        <button type="submit" className={cn(item, "w-full text-coral hover:text-coral [&_svg]:!text-coral")}>
          <LogOut /> Sair
        </button>
      </LogoutForm>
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
    return (
      <div className="flex items-center gap-1.5">
        <LoginLink className="inline-flex h-10 items-center rounded-full px-4 text-[14px] font-medium text-ink transition-colors hover:bg-hover">Entrar</LoginLink>
        <Link
          href="/cadastro"
          className="hidden h-10 items-center rounded-full bg-ink px-4 text-[14px] font-medium text-on-ink transition-opacity hover:opacity-85 lg:inline-flex"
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
          "flex h-10 items-center gap-2 rounded-full pl-1 pr-2.5 text-[14px] font-medium text-ink transition-colors hover:bg-hover",
          open && "bg-hover",
        )}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar name={user.name} />
        <span className="max-w-[120px] truncate">{first}</span>
        <ChevronDown className={cn("size-4 text-fg-2 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 rounded-[16px] bg-card p-1.5 shadow-pop animate-fade-up [animation-duration:.2s]"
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
