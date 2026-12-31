import Link from "next/link";
import { Plus } from "lucide-react";
import { money } from "@/lib/format";
import { photoName } from "@/lib/home-shelves";
import { isMonthly, monthlyText } from "@/lib/list-price";
import { promoOf } from "@/lib/price-type";
import { closedByHours } from "@/lib/hours";
import type { PhotoTile as Item } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { ItemArt } from "../item-art";
import { storeHref } from "../item-href";

/*
 * Produto por foto no Início: foto grande, nome, preço e o "+" preto. Tocar no cartão abre o produto
 * na loja; o "+" já começa a pôr na sacola (com a loja fechada, ou sem preço fechado, só abre).
 */

/** as fotos do lojista costumam ter sobra em volta: um leve zoom aproxima o produto */
const ZOOM = "[&>img]:scale-[1.12]";

function PriceLine({ item, unit, className }: { item: Item; unit: string | null; className?: string }) {
  const promo = item.promoPrice;
  const now = promo ?? item.price;
  if (item.priceType === "QUOTE") return <span className={cn("block font-bold text-ink", className)}>Sob orçamento</span>;
  if (isMonthly(item)) return <span className={cn("block font-bold tracking-[-0.02em] text-ink", className)}>{monthlyText(now)}</span>;
  if (now === 0) return <span className={cn("block font-bold text-mint", className)}>Grátis</span>;
  return (
    <span className={cn("flex min-w-0 flex-wrap items-baseline gap-x-1.5 leading-[1.25] tracking-[-0.02em]", className)}>
      {item.priceType === "FROM" && <small className="text-[11.5px] font-normal tracking-normal text-fg-2 sm:text-[12.5px]">a partir de</small>}
      <b className={cn("font-bold", promo != null ? "text-mint" : "text-ink")}>{money(now)}</b>
      {item.priceType !== "FROM" && item.max != null && item.max > now && <b className={cn("font-bold", promo != null ? "text-mint" : "text-ink")}>a {money(item.max)}</b>}
      {unit && <small className="text-[11.5px] font-normal tracking-normal text-fg-2 sm:text-[12.5px]">{unit}</small>}
      {promo != null && <s className="text-[11.5px] font-normal text-fg-3 sm:text-[12.5px]">{promoOf(item)?.was}</s>}
    </span>
  );
}

function PlusLink({ item, className }: { item: Item; className?: string }) {
  // curso não vai para a sacola: o cartão já abre
  if (isMonthly(item)) return null;
  const adds = !closedByHours(item.store) && !item.off && item.priceType !== "QUOTE";
  return (
    <Link
      href={storeHref(item.store.slug, "HOME", `${adds ? "add" : "p"}-${item.id}`)}
      aria-label={`${adds ? "Adicionar" : "Ver"} ${item.name}`}
      className={cn("hit press grid size-[30px] shrink-0 place-items-center rounded-full bg-ink text-on-ink sm:size-[34px]", className)}
    >
      <Plus className="size-[15px] sm:size-[17px]" strokeWidth={2.2} aria-hidden />
    </Link>
  );
}

/** "Pastelaria Mms · fechada": o nome encurta, o aviso fica inteiro */
function StoreLine({ item, className }: { item: Item; className?: string }) {
  return (
    <span className={cn("mt-px flex min-w-0 text-[11.5px] leading-[1.35] text-fg-2 sm:text-[12.5px]", className)}>
      <span className="truncate">{item.store.name}</span>
      {closedByHours(item.store) ? (
        <span className="shrink-0">&nbsp;· fechada</span>
      ) : item.store.paused ? (
        <span className="shrink-0">&nbsp;· pausada</span>
      ) : (
        item.off && <span className="shrink-0">&nbsp;· fora do horário</span>
      )}
    </span>
  );
}

/** Cartão em pé. `art` traz a altura da foto; sem `store`, a linha da loja sai (já está no cartão ao lado) */
export function PhotoTile({
  item,
  art,
  showStore = true,
  sizes = "(min-width: 768px) 320px, 50vw",
  priority,
  className,
}: {
  item: Item;
  art: string;
  showStore?: boolean;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  const { title, unit } = photoName(item);
  return (
    <article className={cn("group relative flex min-w-0 flex-col", className)}>
      <Link href={storeHref(item.store.slug, "HOME", `p-${item.id}`)} className="press flex min-h-0 flex-1 flex-col rounded-[19px] sm:rounded-[22px]">
        <ItemArt name="" imageUrl={item.imageUrl} emoji={productEmoji(item, item.store.category)} className={cn("w-full", ZOOM, art)} rounded="rounded-[19px] sm:rounded-[22px]" sizes={sizes} priority={priority} />
        <span className="mt-[7px] truncate text-[12.5px] font-medium leading-[1.3] text-ink sm:text-[14.5px]">{title}</span>
        <PriceLine item={item} unit={unit} className="text-[13.5px] sm:text-[16px]" />
        {showStore && <StoreLine item={item} />}
      </Link>
      {/* fora do link do cartão (link dentro de link não vale), por cima do canto da foto */}
      <span className={cn("pointer-events-none absolute inset-x-0 top-0 block w-full", art)}>
        <PlusLink item={item} className="pointer-events-auto absolute bottom-2 right-2 ring-[2.5px] ring-white/55" />
      </span>
    </article>
  );
}

/** O preço do cartão grande, numa pílula. Preço que varia mostra o menor, com "desde" */
function PricePill({ item, unit }: { item: Item; unit: string | null }) {
  const promo = item.promoPrice;
  const now = promo ?? item.price;
  const only = item.priceType === "QUOTE" ? "Sob orçamento" : isMonthly(item) ? monthlyText(now) : now === 0 ? "Grátis" : null;
  const from = !only && (item.priceType === "FROM" || (item.max ?? 0) > now);
  return (
    <span className="mt-0.5 flex shrink-0 flex-col items-end">
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap rounded-full bg-sunken px-3.5 py-2 text-[15px] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">
        {from && <small className="text-[12px] font-normal tracking-normal text-fg-2">desde</small>}
        {promo != null && !only && (
          <>
            <span className="sr-only">de </span>
            <s className="text-[12px] font-normal tracking-normal text-fg-2">{money(item.price)}</s>
            <span className="sr-only"> por </span>
          </>
        )}
        <b className={cn("font-semibold", !only && promo != null && "text-mint", only === "Grátis" && "text-mint")}>{only ?? money(now)}</b>
      </span>
      {!only && unit && <small className="mt-1 pr-3.5 text-[12px] leading-none text-fg-2">{unit}</small>}
    </span>
  );
}

/** Cartão grande das fileiras do Início: uma foto por vez, com nome, loja e preço embaixo. O cartão todo abre o produto. */
export function PhotoCard({ item }: { item: Item }) {
  const { title, unit } = photoName(item);
  return (
    <article className="w-[83%] max-w-[340px] shrink-0 snap-start sm:w-[300px]">
      <Link href={storeHref(item.store.slug, "HOME", `p-${item.id}`)} className="press block rounded-[28px]">
        <ItemArt name="" imageUrl={item.imageUrl} emoji={productEmoji(item, item.store.category)} className="aspect-[17/19] w-full" rounded="rounded-[28px]" sizes="(min-width: 640px) 300px, 83vw" />
        <span className="mt-3.5 flex items-start justify-between gap-3 pl-1">
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[17.5px] font-semibold leading-[1.2] tracking-[-0.03em] text-ink">{title}</span>
            <StoreLine item={item} className="mt-1 text-[14px] sm:text-[14px]" />
          </span>
          <PricePill item={item} unit={unit} />
        </span>
      </Link>
    </article>
  );
}
