import Link from "next/link";
import { Suspense } from "react";
import { Bell } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { BetaBadge } from "@/components/brand/beta-badge";
import { APP_BETA } from "@/lib/constants";
import { SearchBox, SearchBoxFromUrl } from "./search-box";
import { UserMenu, type SiteUser } from "./user-menu";
import { HeaderShell } from "./discovery/header-shell";
import { HeaderNav } from "./header-nav";
import { CityPicker } from "./city-picker";

export function greeting(now = new Date()) {
  const h =
    Number(
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(now),
    ) % 24;
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** Chip "Rinópolis" (pino do Maps) dentro da busca: abre o seletor de cidade */
const CityChip = () => <CityPicker variant="chip" />;

/**
 * Cabeçalho do app público.
 * - celular: cidade + sino e a busca (recolhe ao rolar);
 * - tablet: marca, links, busca e conta numa barra;
 * - desktop (lg+): só a busca em pílula, centralizada (marca, links e conta
 *   ficam na barra lateral).
 */
export function SiteHeader({ user, couponDot = false }: { user: SiteUser; couponDot?: boolean }) {
  return (
    <HeaderShell
      mobileTop={
        <div className="relative flex h-12 items-center justify-center px-14 pt-1">
          {APP_BETA && <BetaBadge className="absolute left-4 top-1/2 z-20 -translate-y-1/2" />}
          <CityPicker variant="title" />
          <Link
            href="/cupons"
            aria-label={couponDot ? "Cupons e novidades: tem cupom valendo" : "Cupons e novidades"}
            className="hit absolute right-4 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-95"
          >
            <Bell className="size-[17px]" strokeWidth={1.9} />
            {/* antes ficava sempre aceso, mesmo sem cupom nenhum */}
            {couponDot && <span aria-hidden className="absolute right-[7px] top-[7px] size-2 rounded-full bg-coral ring-2 ring-card" />}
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
