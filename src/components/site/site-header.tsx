import Link from "next/link";
import { Suspense } from "react";
import { Heart, TicketPercent } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { SearchBox, SearchBoxFromUrl } from "./search-box";
import { UserMenu, type SiteUser } from "./user-menu";

/** Cabeçalho "vidro" fixo do app público */
export function SiteHeader({ user }: { user: SiteUser }) {
  const navLink =
    "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg";
  return (
    <header className="sticky top-0 z-40 border-b-[.5px] border-line bg-bg/85 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 sm:px-6 lg:gap-6 lg:px-8">
        <Link href="/" aria-label="RinoShop — início" className="shrink-0 sm:hidden">
          <LogoMark className="size-8" />
        </Link>
        <span className="hidden shrink-0 sm:block">
          <Logo />
        </span>
        <Suspense fallback={<SearchBox className="max-w-[600px] flex-1" />}>
          <SearchBoxFromUrl className="max-w-[600px] flex-1" />
        </Suspense>
        <nav className="ml-auto hidden items-center gap-0.5 md:flex">
          <Link href="/cupons" className={navLink}>
            <TicketPercent className="size-4" /> Cupons
          </Link>
          <Link href="/favoritos" className={navLink}>
            <Heart className="size-4" /> Favoritos
          </Link>
        </nav>
        <div className="hidden shrink-0 md:block">
          <UserMenu user={user} />
        </div>
      </div>
    </header>
  );
}
