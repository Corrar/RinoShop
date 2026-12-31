import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { openStores } from "@/lib/open-stores";
import type { StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";

/** "4 lojas abertas, agora em Rinópolis": leva à lista de lojas, já só com as abertas */
export function OpenStoresPill({ data: d }: { data: NonNullable<ReturnType<typeof openStores<StoreCardData>>> }) {
  return (
    <Link href={d.open ? "/?aberto=1#lojas" : "/#lojas"} className="press flex h-[72px] items-center gap-3.5 rounded-[26px] bg-card pl-3.5 pr-4 shadow-float sm:max-w-[460px]">
      <span aria-hidden className="flex shrink-0 -space-x-[13px]">
        {d.faces.map((s) => (
          <StoreLogo key={s.id} name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={42} className={cn("ring-[3px]! ring-card!", !d.open && "grayscale")} />
        ))}
      </span>
      <span className="grid min-w-0 flex-1 leading-[1.3]">
        <b className="truncate text-[15px] font-semibold tracking-[-0.025em] text-ink">{d.title}</b>
        <span className={cn("truncate text-[12.5px] font-medium", d.open ? "text-mint" : "text-fg-2")}>{d.sub}</span>
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3" strokeWidth={2.2} aria-hidden />
    </Link>
  );
}
