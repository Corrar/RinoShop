import Link from "next/link";
import type { StoreCardData } from "@/lib/queries/public";
import { closedByHours, openWord } from "@/lib/hours";
import { Rail } from "../bits";
import { StoreAvatar, storeHref } from "../store-card";

/** Trilho compacto "Peça de novo": logo redondo + nome + tempo/status */
export function FavoriteRail({ stores }: { stores: StoreCardData[] }) {
  return (
    <Rail className="gap-2">
      {stores.map((s) => (
        <Link
          key={s.id}
          href={storeHref(s.slug, "FAVORITES")}
          className="group flex w-[84px] shrink-0 snap-start flex-col items-center gap-1.5 text-center"
        >
          <StoreAvatar store={s} size={64} dim={closedByHours(s)} />
          <span className="grid w-full leading-tight">
            <span className="truncate text-[12.5px] text-fg">{s.name}</span>
            <span className="truncate text-[11.5px] text-fg-3">
              {s.open && s.deliveryAvailable && s.deliveryTimeMin ? `${s.deliveryTimeMin} min` : openWord(s)}
            </span>
          </span>
        </Link>
      ))}
    </Rail>
  );
}
