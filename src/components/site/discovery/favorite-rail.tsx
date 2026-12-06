import Link from "next/link";
import type { StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { Rail } from "../bits";
import { StoreAvatar, storeHref } from "../store-card";

/** Trilho compacto "Seus favoritos / Peça de novo": logo + nome + status */
export function FavoriteRail({ stores }: { stores: StoreCardData[] }) {
  return (
    <Rail>
      {stores.map((s) => (
        <Link
          key={s.id}
          href={storeHref(s.slug, "FAVORITES")}
          className="group flex w-[88px] shrink-0 snap-start flex-col items-center gap-2 rounded-[20px] px-1 pb-1 pt-1.5 text-center transition-transform duration-300 ease-spring active:scale-[.95] motion-reduce:active:scale-100"
        >
          <StoreAvatar
            store={s}
            size={64}
            dim={!s.open}
            className="transition-transform duration-300 ease-spring group-hover:-translate-y-0.5"
          />
          <span className="grid w-full gap-0.5 leading-tight">
            <span className="truncate text-[12.5px] font-semibold">{s.name}</span>
            <span className={cn("truncate text-[11px]", s.open ? "text-mint" : "text-fg-3")}>
              {s.open ? "Aberta" : "Fechada"}
            </span>
          </span>
        </Link>
      ))}
    </Rail>
  );
}
