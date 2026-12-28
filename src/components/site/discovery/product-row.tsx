import Link from "next/link";
import { Plus } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { closedByHours, openWord } from "@/lib/hours";
import type { EventSource } from "@/lib/constants";
import type { CategoryLite } from "@/lib/queries/public";
import type { HighlightPart } from "@/lib/search";
import { isMonthly, type PriceExtra } from "@/lib/list-price";
import { promoLabel, promoOf } from "@/lib/price-type";
import { COURSE_EMOJI, productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Dot, Highlight, OffPill, Price } from "../bits";
import { ItemArt } from "../item-art";
import { itemHref, storeHref } from "../store-card";
import { oneLine } from "@/lib/multiline";

export type ProductRowData = PriceExtra & {
  id: string;
  name: string;
  parts: HighlightPart[];
  section: string;
  description: string;
  tags: string;
  imageUrl: string | null;
  price: number;
  promoPrice: number | null;
  priceType?: string | null;
  vehicle?: true;
  emoji?: string;
  store: {
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    open: boolean;
    openLabel: string;
    paused?: boolean;
    category: CategoryLite;
  };
};

/** Item de produto estilo iFood: texto à esquerda, arte em quadrado cinza-claro à direita */
export function ProductRow({ product: p, from = "SEARCH" }: { product: ProductRowData; from?: EventSource }) {
  return (
    <div className="relative">
    <Link
      href={itemHref(p.store.slug, from, p)}
      className="press group flex items-start gap-3 py-3 sm:gap-4 sm:py-4"
    >
      <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5 sm:gap-1">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-fg-2 sm:text-[12.5px]">
          <StoreLogo name={p.store.name} logoUrl={p.store.logoUrl} color={p.store.brandColor} size={18} />
          <span className="truncate">{p.store.name}</span>
          <Dot className="px-0" />
          <span className={cn("shrink-0", closedByHours(p.store) ? "text-fg-3" : "text-fg-2")}>
            {openWord(p.store)}
          </span>
        </span>
        <Highlight parts={p.parts} className="line-clamp-2 text-[14px] leading-snug text-ink sm:text-[15px]" />
        {p.description && <span className="line-clamp-2 text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">{oneLine(p.description)}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Price price={p.price} promoPrice={p.promoPrice} priceType={p.priceType} unit={p.unit} max={p.max} pack={p.pack} about={p.about} className="text-[14px] sm:text-[15px]" />
          <OffPill label={promoLabel(promoOf(p))} />
        </span>
      </span>
      <ItemArt
        name={p.name}
        imageUrl={p.imageUrl}
        emoji={p.emoji ?? (isMonthly(p) ? COURSE_EMOJI : productEmoji(p, p.store.category))}
        className="zoom-media size-[88px] sm:size-[116px]"
        rounded="rounded-[12px]"
        dim={closedByHours(p.store)}
      />
    </Link>
    {/* "+" abre o produto direto na loja (fora do link da linha: nada de link dentro de link) */}
    {!p.vehicle && !isMonthly(p) && !closedByHours(p.store) && (
      <Link
        href={storeHref(p.store.slug, from, `add-${p.id}`)}
        aria-label={`Adicionar ${p.name}`}
        className="hit press absolute right-1.5 top-[64px] grid size-[30px] place-items-center rounded-full bg-card text-coral shadow-[0_2px_8px_rgb(0_0_0/.18)] transition-colors hover:bg-coral hover:text-white sm:top-[92px] sm:size-8"
      >
        <Plus className="size-4 sm:size-[18px]" strokeWidth={2.6} />
      </Link>
    )}
    </div>
  );
}
