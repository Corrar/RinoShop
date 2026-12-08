import Link from "next/link";
import { Suspense } from "react";
import { Bell, ChevronDown, MapPin } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { SearchBox, SearchBoxFromUrl } from "./search-box";
import { UserMenu, type SiteUser } from "./user-menu";
import { HeaderShell } from "./discovery/header-shell";
import { HeaderNav } from "./header-nav";

export function greeting(now = new Date()) {
  const h =
    Number(
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(now),
    ) % 24;
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** "Rinópolis, SP ⌄" (cidade fixa por enquanto) */
function AddressChip({ className }: { className?: string }) {
  return (
    <span
      className={cn("min-w-0 items-center gap-1.5 text-[14px] font-medium text-ink", className ?? "inline-flex")}
      title="Mostrando lojas de Rinópolis, SP"
    >
      <MapPin className="size-4 shrink-0 text-coral" strokeWidth={2} />
      <span className="truncate">Rinópolis, SP</span>
      <ChevronDown className="size-4 shrink-0 text-coral" strokeWidth={2.2} />
    </span>
  );
}

/** Cabeçalho branco do app público (saudação + endereço no celular; barra única no desktop) */
export function SiteHeader({ user }: { user: SiteUser }) {
  return (
    <HeaderShell
      mobileTop={
        <div className="relative flex h-[52px] items-center justify-center px-14 pt-1">
          <span className="inline-flex min-w-0 items-center gap-1 text-[15px] font-medium text-ink" title="Mostrando lojas de Rinópolis, SP">
            <span className="truncate">Rinópolis, SP</span>
            <ChevronDown className="size-4 shrink-0 text-coral" strokeWidth={2.4} />
          </span>
          <Link
            href="/cupons"
            aria-label="Cupons e novidades"
            className="absolute right-4 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-sunken text-ink transition-colors active:bg-raised"
          >
            <Bell className="size-[20px]" strokeWidth={2} />
            <span aria-hidden className="absolute right-2 top-2 size-2 rounded-full bg-coral ring-2 ring-white" />
          </Link>
        </div>
      }
      desktop={
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center gap-4 px-6 lg:gap-6">
          <span className="shrink-0">
            <Logo />
          </span>
          <HeaderNav />
          <div className="min-w-0 flex-1">
            <Suspense fallback={<SearchBox className="max-w-[560px]" />}>
              <SearchBoxFromUrl className="max-w-[560px]" placeholder="Busque por item ou loja" />
            </Suspense>
          </div>
          <AddressChip className="hidden shrink-0 xl:inline-flex" />
          <div className="shrink-0">
            <UserMenu user={user} />
          </div>
        </div>
      }
      search={
        <Suspense fallback={<SearchBox />}>
          <SearchBoxFromUrl placeholder="Busque por item ou loja" />
        </Suspense>
      }
    />
  );
}
