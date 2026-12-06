import Link from "next/link";
import { ProductThumb } from "@/components/brand/illustration";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import type { CategoryLite } from "@/lib/queries/public";
import type { HighlightPart } from "@/lib/search";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Highlight, Price } from "../bits";
import { storeHref } from "../store-card";

export type ProductRowData = {
  id: string;
  name: string;
  parts: HighlightPart[];
  section: string;
  description: string;
  tags: string;
  imageUrl: string | null;
  price: number;
  promoPrice: number | null;
  store: {
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    open: boolean;
    openLabel: string;
    category: CategoryLite;
  };
};

/** Item de produto estilo iFood: texto à esquerda, miniatura ilustrada à direita */
export function ProductRow({ product: p, from = "SEARCH" }: { product: ProductRowData; from?: EventSource }) {
  const promo = p.promoPrice != null && p.promoPrice < p.price;
  const off = promo ? Math.round((1 - (p.promoPrice as number) / p.price) * 100) : 0;
  return (
    <Link
      href={storeHref(p.store.slug, from, `p-${p.id}`)}
      className="group flex items-start gap-3.5 rounded-[22px] p-3 transition-[transform,background-color] duration-300 ease-spring hover:bg-card active:scale-[.98] motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <span className="grid min-w-0 flex-1 gap-1">
        <Highlight parts={p.parts} className="line-clamp-2 text-[15px] font-semibold leading-snug" />
        {p.description && <span className="line-clamp-2 text-[13px] leading-snug text-fg-3">{p.description}</span>}
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Price price={p.price} promoPrice={p.promoPrice} className="text-[14px]" />
          {off > 0 && (
            <span className="rounded-full bg-mint/15 px-1.5 py-px text-[11px] font-bold text-mint">-{off}%</span>
          )}
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-fg-3">
          <StoreLogo name={p.store.name} logoUrl={p.store.logoUrl} color={p.store.brandColor} size={18} />
          <span className="truncate font-medium text-fg-2">{p.store.name}</span>
          <span aria-hidden>·</span>
          <span className={cn("shrink-0", p.store.open ? "text-mint" : "text-fg-3")}>
            {p.store.open ? "Aberta" : "Fechada"}
          </span>
        </span>
      </span>
      <ProductThumb
        name={p.name}
        imageUrl={p.imageUrl}
        emoji={productEmoji(p, p.store.category)}
        color={p.store.category.color}
        className={cn(
          "size-[92px] transition-transform duration-500 ease-spring group-hover:-rotate-2 group-hover:scale-[1.03] motion-reduce:transition-none sm:size-[100px]",
          !p.store.open && "opacity-80 saturate-[.55]",
        )}
        rounded="rounded-[20px]"
      />
    </Link>
  );
}
