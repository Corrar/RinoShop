import Link from "next/link";
import { BadgeCheck, ChevronRight, MapPin, TicketPercent } from "lucide-react";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { CategoryIcon } from "@/components/brand/category-icon";
import type { EventSource } from "@/lib/constants";
import type { StoreCardData } from "@/lib/queries/public";
import type { StoreHit } from "@/lib/search";
import { cn } from "@/lib/utils";
import { DeliveryInfo, Highlight, OpenPill, Price, Rating, SponsoredTag } from "./bits";
import { AdTracker } from "./ad-tracker";

export const storeHref = (slug: string, from: EventSource, hash?: string) =>
  `/loja/${slug}?from=${from}${hash ? `#${hash}` : ""}`;

/** Card vertical (trilhos da home, grades de categoria/favoritos) */
export function StoreCard({
  store,
  from,
  sponsored,
  promotionId,
  className,
}: {
  store: StoreCardData;
  from: EventSource;
  sponsored?: boolean;
  promotionId?: string | null;
  className?: string;
}) {
  const card = (
    <Link
      href={storeHref(store.slug, sponsored ? "AD" : from)}
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-[24px] border-[.5px] border-line-2 bg-card shadow-mat",
        "transition-[transform,border-color] duration-300 ease-spring hover:-translate-y-1 hover:border-fg-3/50",
      )}
    >
      <StoreCover coverUrl={store.coverUrl} color={store.brandColor} className="h-[92px]">
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {sponsored && <SponsoredTag />}
            {!sponsored && store.isNew && (
              <span className="rounded-full bg-black/55 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[.1em] text-white backdrop-blur">
                Novo
              </span>
            )}
          </div>
          {store.couponCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-ink shadow-sm">
              <TicketPercent className="size-3" />
              {store.couponCount > 1 ? `${store.couponCount} cupons` : "Cupom"}
            </span>
          )}
        </div>
      </StoreCover>
      <div className="relative flex flex-1 flex-col px-4 pb-4">
        <div className="-mt-7 mb-2.5 flex items-end justify-between gap-2">
          <StoreLogo
            name={store.name}
            logoUrl={store.logoUrl}
            color={store.brandColor}
            size={54}
            className="ring-[3px] ring-card transition-transform duration-300 ease-spring group-hover:-rotate-3"
          />
          <OpenPill open={store.open} className="mb-0.5" />
        </div>
        <h3 className="flex items-center gap-1 font-display text-[17px] font-bold leading-tight tracking-[-0.03em]">
          <span className="truncate">{store.name}</span>
          {store.verified && <BadgeCheck className="size-4 shrink-0 text-sky" aria-label="Loja verificada" />}
        </h3>
        <p className="mt-0.5 line-clamp-1 text-[13px] text-fg-3">{store.tagline || store.category.name}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-fg-2">
          <Rating value={store.ratingAvg} count={store.ratingCount} />
          <span className="text-fg-3">·</span>
          <span className="inline-flex items-center gap-1 truncate">
            <CategoryIcon name={store.category.icon} className="size-3.5" />
            <span style={{ color: store.category.color }} className="truncate font-medium">
              {store.category.name}
            </span>
          </span>
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-[12.5px] text-fg-2">
          <DeliveryInfo store={store} className="truncate" />
          <span className="inline-flex shrink-0 items-center gap-1 text-fg-3">
            <MapPin className="size-3" />
            {store.neighborhood}
          </span>
        </div>
      </div>
    </Link>
  );
  if (sponsored && promotionId) {
    return (
      <AdTracker storeId={store.id} promotionId={promotionId} source={from} className={cn("h-full", className)}>
        {card}
      </AdTracker>
    );
  }
  return <div className={cn("h-full", className)}>{card}</div>;
}

/** Linha horizontal (resultados de busca) com produtos encontrados realçados */
export function StoreRow({ hit, from = "SEARCH" }: { hit: StoreHit; from?: EventSource }) {
  const row = (
    <div
      className={cn(
        "group relative min-w-0 rounded-[22px] border-[.5px] bg-card p-3.5 shadow-mat transition-[transform,border-color] duration-300 ease-spring hover:-translate-y-0.5 sm:p-4",
        hit.sponsored ? "border-amber/40" : "border-line-2 hover:border-fg-3/50",
      )}
    >
      <Link href={storeHref(hit.slug, hit.sponsored ? "AD" : from)} className="flex items-start gap-3.5">
        <StoreLogo name={hit.name} logoUrl={hit.logoUrl} color={hit.brandColor} size={60} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {hit.sponsored && <SponsoredTag onDark={false} className="!bg-amber/15 !text-amber" />}
            <OpenPill open={hit.open} label={hit.open ? "Aberto" : hit.openLabel} className="!py-0.5" />
          </div>
          <h3 className="mt-1.5 flex items-center gap-1 font-display text-[18px] font-bold leading-tight tracking-[-0.03em]">
            <Highlight parts={hit.nameParts} className="truncate" />
            {hit.verified && <BadgeCheck className="size-4 shrink-0 text-sky" aria-label="Loja verificada" />}
          </h3>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-fg-3">{hit.tagline}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-fg-2">
            <Rating value={hit.ratingAvg} count={hit.ratingCount} />
            <span className="text-fg-3">·</span>
            <span style={{ color: hit.category.color }} className="font-medium">
              {hit.category.name}
            </span>
            <span className="text-fg-3">·</span>
            <DeliveryInfo store={hit} />
            {hit.couponCount > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-coral">
                <TicketPercent className="size-3.5" />
                {hit.couponCount > 1 ? `${hit.couponCount} cupons` : "Cupom ativo"}
              </span>
            )}
          </div>
          {(hit.reason || hit.matchedTags.length > 0) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {hit.reason && !hit.matchedProducts.length && (
                <span className="text-[12px] text-fg-3">{hit.reason}</span>
              )}
              {hit.matchedTags.map((t) => (
                <span key={t} className="rounded-full bg-amber/12 px-2 py-0.5 text-[11.5px] font-medium text-amber">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
        <ChevronRight className="mt-1 hidden size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 sm:block" />
      </Link>
      {hit.matchedProducts.length > 0 && (
        <div className="no-scrollbar -mx-3.5 mt-3 flex gap-2 overflow-x-auto px-3.5 sm:mx-0 sm:px-0 sm:pl-[74px]">
          {hit.matchedProducts.map((p) => (
            <Link
              key={p.id}
              href={storeHref(hit.slug, hit.sponsored ? "AD" : from, `p-${p.id}`)}
              className="flex min-w-[180px] max-w-[300px] shrink-0 items-center justify-between gap-3 rounded-2xl bg-sunken px-3 py-2 text-[13px] transition-colors hover:bg-raised"
            >
              <Highlight parts={p.parts} className="min-w-0 truncate font-medium" />
              <Price price={p.price} promoPrice={p.promoPrice} className="shrink-0 text-[12.5px]" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
  if (hit.sponsored && hit.promotionId) {
    return (
      <AdTracker storeId={hit.id} promotionId={hit.promotionId} source={from}>
        {row}
      </AdTracker>
    );
  }
  return row;
}
