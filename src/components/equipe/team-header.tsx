import Link from "next/link";
import { House } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";

type TeamStore = { slug: string; name: string; logoUrl: string | null; brandColor: string };

/** Topo da página da equipe: a loja, o papel da pessoa e a volta para o app */
export function TeamHeader({ store, subtitle }: { store: TeamStore; subtitle: string }) {
  return (
    <header className="flex items-center gap-3 pb-5">
      <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={44} />
      <div className="min-w-0 flex-1 leading-tight">
        <h1 className="truncate text-[17px] font-bold tracking-[-0.02em] text-ink">{store.name}</h1>
        <p className="truncate text-[13px] text-fg-2">{subtitle}</p>
      </div>
      <Link href="/" aria-label="Ir para o Vitraa" className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-colors hover:bg-hover">
        <House className="size-[18px]" />
      </Link>
    </header>
  );
}
