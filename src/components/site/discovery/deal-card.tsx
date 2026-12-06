import Link from "next/link";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import { money } from "@/lib/format";
import type { DealData } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Dot, OffPill, deliveryParts } from "../bits";
import { ItemArt } from "../item-art";
import { storeHref } from "../store-card";

/**
 * Produto em oferta (referência: "Suas bebidas favoritas" do iFood):
 * arte sobre quadrado cinza-claro com o logo da loja no canto, preço verde
 * + selo "-22%", nome em 2 linhas e "tempo • taxa" em cinza.
 */
export function DealCard({ deal, from = "HOME", className }: { deal: DealData; from?: EventSource; className?: string }) {
  const d = deliveryParts(deal.store);
  return (
    <Link
      href={storeHref(deal.store.slug, from, `p-${deal.id}`)}
      className={cn("group flex w-[150px] shrink-0 snap-start flex-col sm:w-[168px]", className)}
    >
      <ItemArt
        name={deal.name}
        imageUrl={deal.imageUrl}
        emoji={productEmoji(deal, deal.store.category)}
        className="aspect-square w-full transition-[filter] duration-200 group-hover:brightness-[.97]"
        rounded="rounded-[8px]"
        dim={!deal.store.open}
        scale={0.5}
      >
        <StoreLogo
          name={deal.store.name}
          logoUrl={deal.store.logoUrl}
          color={deal.store.brandColor}
          size={28}
          className="absolute left-2 top-2 !text-[10px] ring-2 ring-white"
        />
        {!deal.store.open && (
          <span className="absolute inset-x-2 bottom-2 rounded-[4px] bg-white/90 px-2 py-0.5 text-center text-[11px] font-medium text-fg-2">
            Loja fechada
          </span>
        )}
      </ItemArt>
      <span className="mt-2 flex items-center gap-1.5">
        <b className="text-[16px] font-semibold leading-tight text-mint">{money(deal.promoPrice)}</b>
        <OffPill pct={deal.offPct} />
      </span>
      <span className="mt-1 line-clamp-2 text-[14px] leading-[1.3] text-fg">{deal.name}</span>
      <span className="mt-1 flex min-w-0 items-center text-[12px] text-fg-3">
        {d.time ? (
          <>
            <span className="shrink-0">{d.time}</span>
            {d.fee && (
              <>
                <Dot className="px-1" />
                <span className={cn("truncate", d.free && "text-mint")}>{d.fee}</span>
              </>
            )}
          </>
        ) : (
          <span className="truncate">{deal.store.name}</span>
        )}
      </span>
    </Link>
  );
}
