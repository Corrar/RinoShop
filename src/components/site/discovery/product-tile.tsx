import { closedByHours } from "@/lib/hours";
import Link from "next/link";
import { Plus } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import { money } from "@/lib/format";
import type { ProductTileData } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import { OffPill, deliveryParts } from "../bits";
import { ItemArt } from "../item-art";
import { storeHref } from "../store-card";

/**
 * Cartão de produto no estilo "Hits" do iFood: foto/arte quadrada com o botão
 * "+" no canto (abre o produto direto na loja), preço com o cheio riscado e o
 * selo de desconto, nome em 2 linhas e a loja embaixo.
 * `rank` mostra a posição (Top 10).
 */
export function ProductTile({
  item,
  from = "HOME",
  rank,
  className,
}: {
  item: ProductTileData;
  from?: EventSource;
  rank?: number;
  className?: string;
}) {
  const d = deliveryParts(item.store);
  const promo = item.promoPrice != null;
  const closed = closedByHours(item.store);
  return (
    <div className={cn("group relative flex w-[124px] shrink-0 snap-start flex-col sm:w-[164px]", className)}>
      <Link href={storeHref(item.store.slug, from, `p-${item.id}`)} className="press flex flex-1 flex-col">
        <ItemArt
          name={item.name}
          imageUrl={item.imageUrl}
          emoji={productEmoji(item, item.store.category)}
          className="zoom-media aspect-square w-full"
          rounded="rounded-[12px]"
          dim={closed}
          scale={0.5}
        >
          {rank != null ? (
            <span
              aria-label={`${rank}º lugar`}
              className="absolute left-0 top-0 grid h-6 min-w-7 place-items-center rounded-br-[10px] bg-ink px-1.5 text-[12px] font-extrabold tabular-nums leading-none text-on-ink sm:h-7 sm:min-w-8 sm:rounded-br-[12px] sm:px-2 sm:text-[13px]"
            >
              {rank}º
            </span>
          ) : (
            <StoreLogo
              name={item.store.name}
              logoUrl={item.store.logoUrl}
              color={item.store.brandColor}
              size={26}
              className="absolute left-1.5 top-1.5 !text-[10px] ring-2 ring-white max-sm:size-6! sm:left-2 sm:top-2"
            />
          )}
          {closed && (
            <span className="absolute inset-x-2 bottom-2 rounded-[6px] bg-card/90 px-2 py-0.5 text-center text-[11px] font-medium text-fg-2">
              Loja fechada
            </span>
          )}
        </ItemArt>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 sm:mt-2">
          {item.priceType === "FROM" && <span className="text-[11.5px] leading-tight text-fg-2 sm:text-[12px]">a partir de</span>}
          <b className={cn("text-[14px] font-bold leading-tight sm:text-[15px]", promo ? "text-mint" : "text-ink")}>
            {item.priceType === "QUOTE" ? "Sob orçamento" : money(promo ? (item.promoPrice as number) : item.price)}
          </b>
          {promo && <s className="text-[11.5px] leading-tight text-fg-3 sm:text-[12px]">{money(item.price)}</s>}
          <OffPill pct={item.offPct} />
        </span>
        <span className="mt-0.5 line-clamp-2 min-h-[2.6em] text-[13px] leading-[1.3] text-fg sm:mt-1 sm:text-[13.5px]">{item.name}</span>
        {/* loja e tempo em linhas separadas: o nome da loja não fica cortado no cartão estreito */}
        <span className="mt-auto flex min-w-0 flex-col pt-1 text-[11.5px] leading-[1.3] text-fg-3 sm:pt-1.5 sm:text-[12px]">
          <span className="flex min-w-0 items-start gap-1">
            {rank != null && (
              <StoreLogo
                name={item.store.name}
                logoUrl={item.store.logoUrl}
                color={item.store.brandColor}
                size={16}
                className="mt-px shrink-0 !text-[7px]"
              />
            )}
            <span className="line-clamp-2">{item.store.name}</span>
          </span>
          {d.time && <span className="mt-0.5 tabular-nums">{d.time}</span>}
        </span>
      </Link>
      {/* "+" fica fora do link do cartão (nada de link dentro de link), sobre o canto da foto */}
      {!closed && (
        <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
          <Link
            href={storeHref(item.store.slug, from, `add-${item.id}`)}
            aria-label={`Adicionar ${item.name}`}
            className="hit press pointer-events-auto absolute bottom-2 right-2 grid size-[30px] place-items-center rounded-full bg-card text-ink shadow-[0_4px_12px_-4px_rgb(30_28_24/.25)] transition-colors duration-200 hover:bg-ink hover:text-on-ink sm:size-[34px]"
          >
            <Plus className="size-4 sm:size-[18px]" strokeWidth={2.2} />
          </Link>
        </div>
      )}
    </div>
  );
}

/** Capa do trilho "Top 10" (cartão vermelho com o número grande) */
export function TopTenCover({ real, className }: { real: boolean; className?: string }) {
  return (
    <div
      className={cn(
        "relative flex aspect-square w-[124px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[12px] p-2.5 text-white sm:w-[164px] sm:p-3",
        className,
      )}
      style={{ background: "linear-gradient(150deg, #F46A4F 0%, #E9452F 45%, #B9301D 100%)" }}
    >
      <span aria-hidden className="absolute -right-2 top-5 rotate-[12deg] text-[44px] leading-none drop-shadow-[0_8px_10px_rgb(0_0_0/.25)] sm:text-[54px]">
        <Emoji char="🔥" />
      </span>
      <span className="relative text-[11px] font-semibold uppercase tracking-[.08em] text-white/85">
        {real ? "Mais pedidos" : "Mais desejados"}
      </span>
      <span className="relative font-black leading-[.82] tracking-[-0.05em]">
        <span className="block text-[21px] sm:text-[26px]">TOP</span>
        <span className="block text-[50px] sm:text-[64px]">10</span>
      </span>
    </div>
  );
}
