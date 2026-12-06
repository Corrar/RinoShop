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
      className={cn("inline-flex min-w-0 items-center gap-1.5 text-[14px] font-medium text-ink", className)}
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
  const first = user?.name.split(" ")[0];
  return (
    <HeaderShell
      mobileTop={
        <div className="flex h-[52px] items-center gap-3 px-4 pt-1">
          <div className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate text-[12.5px] text-fg-2">
              {greeting()}
              {first ? `, ${first}` : ""}
            </span>
            <span className="mt-0.5 inline-flex min-w-0 items-center gap-1 text-[15px] font-medium text-ink">
              <span className="truncate">Rinópolis, SP</span>
              <ChevronDown className="size-4 shrink-0 text-coral" strokeWidth={2.4} />
            </span>
          </div>
          <Link
            href="/cupons"
            aria-label="Cupons e novidades"
            className="relative grid size-10 shrink-0 place-items-center rounded-full text-fg transition-colors active:bg-sunken"
          >
            <Bell className="size-[22px]" strokeWidth={1.7} />
          </Link>
        </div>
      }
      desktop={
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center gap-6 px-6">
          <span className="shrink-0">
            <Logo />
          </span>
          <HeaderNav />
          <div className="min-w-0 flex-1">
            <Suspense fallback={<SearchBox className="max-w-[560px]" />}>
              <SearchBoxFromUrl className="max-w-[560px]" placeholder="Busque por item ou loja" />
            </Suspense>
          </div>
          <AddressChip className="hidden shrink-0 lg:inline-flex" />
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
