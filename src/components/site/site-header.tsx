import Link from "next/link";
import { Suspense } from "react";
import { Bell, ChevronDown } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { MapsPin } from "@/components/brand/maps-pin";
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

/** Chip "Rinópolis" (pino do Maps) dentro da busca, como o "Para Romeu" do compositor */
function CityChip() {
  return (
    <span
      className="mr-1 hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-sunken pl-2.5 pr-3 text-[13px] font-medium text-ink lg:inline-flex"
      title="Mostrando lojas de Rinópolis, SP"
    >
      <MapsPin className="h-[17px] w-auto shrink-0" />
      Rinópolis
    </span>
  );
}

/**
 * Cabeçalho do app público.
 * - celular: cidade + sino e a busca (recolhe ao rolar);
 * - tablet: marca, links, busca e conta numa barra;
 * - desktop (lg+): só a busca em pílula, centralizada (marca, links e conta
 *   ficam na barra lateral).
 */
export function SiteHeader({ user }: { user: SiteUser }) {
  return (
    <HeaderShell
      mobileTop={
        <div className="relative flex h-[52px] items-center justify-center px-14 pt-1">
          <span className="inline-flex min-w-0 items-center gap-1 text-[15px] font-semibold text-ink" title="Mostrando lojas de Rinópolis, SP">
            <MapsPin className="h-[16px] w-auto shrink-0" />
            <span className="truncate">Rinópolis, SP</span>
            <ChevronDown className="size-4 shrink-0 text-fg-2" strokeWidth={2.2} />
          </span>
          <Link
            href="/cupons"
            aria-label="Cupons e novidades"
            className="absolute right-4 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-95"
          >
            <Bell className="size-[19px]" strokeWidth={1.9} />
            <span aria-hidden className="absolute right-2 top-2 size-2 rounded-full bg-coral ring-2 ring-card" />
          </Link>
        </div>
      }
      desktop={
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center gap-4 px-6 lg:justify-center">
          <span className="shrink-0 lg:hidden">
            <Logo />
          </span>
          <HeaderNav />
          <div className="min-w-0 flex-1 lg:max-w-[640px]">
            <Suspense fallback={<SearchBox trailing={<CityChip />} />}>
              <SearchBoxFromUrl placeholder="Busque por item ou loja" trailing={<CityChip />} />
            </Suspense>
          </div>
          <div className="shrink-0 lg:hidden">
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
