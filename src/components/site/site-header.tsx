import Link from "next/link";
import { Suspense } from "react";
import { Bell } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { BetaBadge } from "@/components/brand/beta-badge";
import { APP_BETA } from "@/lib/constants";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { SearchBox, SearchBoxFromUrl } from "./search-box";
import { UserMenu, type SiteUser } from "./user-menu";
import { HeaderShell } from "./discovery/header-shell";
import { HeaderNav } from "./header-nav";
import { CityPicker } from "./city-picker";

/** "Bom dia" no relógio da cidade escolhida */
export function greeting(now = new Date(), tz: StoreZone = DEFAULT_ZONE) {
  const h =
    Number(
      new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hour12: false }).format(now),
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
export function SiteHeader({ user, offerDot = false }: { user: SiteUser; offerDot?: boolean }) {
  return (
    <HeaderShell
      mobileTop={
        <div className="relative z-20 flex h-12 items-center gap-2 px-4">
          <div className="flex min-w-0 flex-1">
            <CityPicker variant="title" />
          </div>
          {APP_BETA && <BetaBadge align="right" className="relative shrink-0" />}
          <Link
            href="/cupons"
            aria-label={offerDot ? "Cupons e novidades: tem cupom ou promoção valendo" : "Cupons e novidades"}
            className="over-chip hit relative grid size-9 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-95"
          >
            <Bell className="size-[17px]" strokeWidth={1.9} />
            {/* antes ficava sempre aceso, mesmo sem nada valendo */}
            {offerDot && <span aria-hidden className="absolute right-[8px] top-[7px] size-2 rounded-full bg-coral ring-2 ring-card" />}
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
