import Link from "next/link";
import { Suspense } from "react";
import { Heart, MapPin, TicketPercent } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { SearchBox, SearchBoxFromUrl } from "./search-box";
import { UserMenu, type SiteUser } from "./user-menu";
import { HeaderShell } from "./discovery/header-shell";

/** Chip de localização (fixo em Rinópolis por enquanto) */
function LocationChip({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2 rounded-full border-[.5px] border-line-2 bg-card/70 py-1 pl-1 pr-3.5 md:max-lg:pr-1",
        className,
      )}
      title="Mostrando lojas de Rinópolis, SP"
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-coral/15 text-coral">
        <MapPin className="size-3.5" strokeWidth={2.4} />
      </span>
      <span className="grid min-w-0 leading-none md:max-lg:hidden">
        <span className="font-mono text-[9px] font-medium uppercase tracking-[.12em] text-fg-3">Você está em</span>
        <b className="mt-[3px] truncate text-[13px] font-semibold tracking-[-0.01em]">Rinópolis, SP</b>
      </span>
    </span>
  );
}

/** Cabeçalho "vidro" fixo do app público */
export function SiteHeader({ user }: { user: SiteUser }) {
  const navLink =
    "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg";
  return (
    <HeaderShell
      top={
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-2.5 px-4 sm:px-6 md:h-16 lg:gap-5 lg:px-8">
          <Link href="/" aria-label="RinoShop — início" className="shrink-0 md:hidden">
            <LogoMark className="size-8" />
          </Link>
          <span className="hidden shrink-0 md:block">
            <Logo />
          </span>
          <LocationChip className="shrink md:shrink-0" />
          <div className="hidden min-w-0 flex-1 md:block">
            <Suspense fallback={<SearchBox className="max-w-[560px]" />}>
              <SearchBoxFromUrl className="max-w-[560px]" />
            </Suspense>
          </div>
          <Link
            href="/cupons"
            aria-label="Cupons"
            className="ml-auto grid size-10 shrink-0 place-items-center rounded-full border-[.5px] border-line-2 bg-card/70 text-fg-2 transition-[transform,color] active:scale-95 md:hidden"
          >
            <TicketPercent className="size-[18px]" />
          </Link>
          <nav className="ml-auto hidden shrink-0 items-center gap-0.5 md:flex">
            <Link href="/cupons" className={navLink} aria-label="Cupons">
              <TicketPercent className="size-4" /> <span className="hidden lg:inline">Cupons</span>
            </Link>
            <Link href="/favoritos" className={navLink} aria-label="Favoritos">
              <Heart className="size-4" /> <span className="hidden lg:inline">Favoritos</span>
            </Link>
          </nav>
          <div className="hidden shrink-0 md:block">
            <UserMenu user={user} />
          </div>
        </div>
      }
      bottom={
        <div className="px-4 pb-2.5 sm:px-6">
          <Suspense fallback={<SearchBox />}>
            <SearchBoxFromUrl placeholder="Buscar lojas, pratos, serviços…" />
          </Suspense>
        </div>
      }
    />
  );
}
