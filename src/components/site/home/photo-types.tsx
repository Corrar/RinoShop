import Link from "next/link";
import type { ProductTileData } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { Rail } from "../bits";
import { ItemArt } from "../item-art";

/** "Escolha pela foto": um quadrado por tipo de produto (Pastéis, Docinhos…) */
export function PhotoTypes({ types }: { types: { slug: string; label: string; item: ProductTileData }[] }) {
  return (
    <Rail className="gap-3">
      {types.map((t) => (
        <Link key={t.slug} href={`/vitrine/${t.slug}`} className="press w-[88px] shrink-0 snap-start text-center sm:w-[116px]">
          <ItemArt
            name=""
            imageUrl={t.item.imageUrl}
            emoji={productEmoji(t.item, t.item.store.category)}
            className="h-[88px] w-full sm:h-[116px] [&>img]:scale-[1.15]"
            rounded="rounded-[22px]"
            sizes="(min-width: 640px) 134px, 102px"
          />
          <span className="mt-[7px] block truncate text-[12.5px] font-medium text-ink sm:text-[13.5px]">{t.label}</span>
        </Link>
      ))}
    </Rail>
  );
}
