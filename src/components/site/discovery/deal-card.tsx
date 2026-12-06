import Link from "next/link";
import { ProductThumb } from "@/components/brand/illustration";
import type { EventSource } from "@/lib/constants";
import { money } from "@/lib/format";
import type { DealData } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { storeHref } from "../store-card";

/** Produto em oferta (trilho "Ofertas do dia"): miniatura, % OFF, preço em mint e loja */
export function DealCard({ deal, from = "HOME", className }: { deal: DealData; from?: EventSource; className?: string }) {
  return (
    <Link
      href={storeHref(deal.store.slug, from, `p-${deal.id}`)}
      className={cn(
        "group flex w-[144px] shrink-0 snap-start flex-col sm:w-[164px]",
        "transition-transform duration-300 ease-spring active:scale-[.97] motion-reduce:active:scale-100",
        className,
      )}
    >
      <span className="relative block">
        <ProductThumb
          name={deal.name}
          imageUrl={deal.imageUrl}
          emoji={productEmoji(deal, deal.store.category)}
          color={deal.store.category.color}
          rounded="rounded-[22px]"
          className={cn(
            "w-full transition-transform duration-500 ease-spring group-hover:-translate-y-1 motion-reduce:transition-none",
            !deal.store.open && "opacity-80 saturate-[.55]",
          )}
        />
        <span className="absolute left-2 top-2 rounded-full bg-coral px-2 py-[3px] font-display text-[12.5px] font-bold leading-none tracking-[-0.02em] text-white shadow-[0_6px_14px_-6px_rgb(0_0_0/.7)]">
          -{deal.offPct}%
        </span>
        {!deal.store.open && (
          <span className="absolute inset-x-2 bottom-2 rounded-full bg-black/65 px-2 py-0.5 text-center text-[11px] font-semibold text-white backdrop-blur">
            Loja fechada
          </span>
        )}
      </span>
      <span className="mt-2 flex items-baseline gap-1.5 px-0.5">
        <b className="text-[15px] font-bold text-mint">{money(deal.promoPrice)}</b>
        <s className="truncate text-[12px] text-fg-3">{money(deal.price)}</s>
      </span>
      <span className="line-clamp-2 px-0.5 text-[13px] font-medium leading-[1.25] text-fg">{deal.name}</span>
      <span className="mt-0.5 truncate px-0.5 text-[12px] text-fg-3">{deal.store.name}</span>
    </Link>
  );
}
