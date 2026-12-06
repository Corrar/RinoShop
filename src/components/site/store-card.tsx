import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, Bike, Clock, Moon, Star, TicketPercent } from "lucide-react";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { ProductThumb } from "@/components/brand/illustration";
import type { EventSource } from "@/lib/constants";
import type { StoreCardData } from "@/lib/queries/public";
import type { HighlightPart, StoreHit } from "@/lib/search";
import { categoryEmoji, productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Highlight, Price, SponsoredTag, deliveryParts, discountHeadline, ratingText } from "./bits";
import { AdTracker } from "./ad-tracker";

export const storeHref = (slug: string, from: EventSource, hash?: string) =>
  `/loja/${slug}?from=${from}${hash ? `#${hash}` : ""}`;

const press =
  "transition-[transform,background-color,border-color,opacity] duration-300 ease-spring active:scale-[.98] motion-reduce:transition-none motion-reduce:active:scale-100";

/** Envolve com AdTracker quando é patrocinado (impressão + clique) */
function Tracked({
  sponsored,
  promotionId,
  storeId,
  from,
  className,
  children,
}: {
  sponsored?: boolean;
  promotionId?: string | null;
  storeId: string;
  from: EventSource;
  className?: string;
  children: ReactNode;
}) {
  if (sponsored && promotionId) {
    return (
      <AdTracker storeId={storeId} promotionId={promotionId} source={from} className={className}>
        {children}
      </AdTracker>
    );
  }
  return <div className={className}>{children}</div>;
}

/** Logo da loja com o selo ilustrado da categoria no canto */
export function StoreAvatar({
  store,
  size = 64,
  dim,
  className,
}: {
  store: Pick<StoreCardData, "name" | "logoUrl" | "brandColor" | "category">;
  size?: number;
  dim?: boolean;
  className?: string;
}) {
  const badge = Math.round(size * 0.4);
  return (
    <span className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      <StoreLogo
        name={store.name}
        logoUrl={store.logoUrl}
        color={store.brandColor}
        size={size}
        className={cn("transition-[filter,opacity] duration-300", dim && "opacity-55 grayscale")}
      />
      <span
        aria-hidden
        className="absolute -bottom-1 -right-1 grid place-items-center rounded-full bg-card leading-none shadow-[0_2px_6px_rgb(0_0_0/.5)] ring-[2px] ring-bg"
        style={{ width: badge, height: badge, fontSize: badge * 0.58 }}
      >
        {categoryEmoji(store.category)}
      </span>
    </span>
  );
}

/** Linha "tempo · taxa" (ou retirada / horário quando fechada) */
function DeliveryLine({ store, className }: { store: StoreCardData; className?: string }) {
  if (!store.open) {
    return (
      <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-fg-3", className)}>
        <Moon className="size-3.5 shrink-0" />
        <span className="truncate">
          <b className="font-semibold text-fg-2">Fechada</b> · {store.openLabel}
        </span>
      </span>
    );
  }
  const d = deliveryParts(store);
  if (!store.deliveryAvailable) {
    return (
      <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-fg-2", className)}>
        <Clock className="size-3.5 shrink-0 text-fg-3" />
        <span className="truncate">Retirada no local · {store.openLabel.replace("Aberto ", "aberta ")}</span>
      </span>
    );
  }
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-fg-2", className)}>
      <Bike className="size-3.5 shrink-0 text-fg-3" />
      <span className="truncate">
        {d.time ?? "Faz entrega"}
        {d.fee && (
          <>
            <span className="text-fg-3"> · </span>
            <span className={d.free ? "font-semibold text-mint" : undefined}>{d.fee}</span>
          </>
        )}
      </span>
    </span>
  );
}

function MetaLine({ store, className }: { store: StoreCardData; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1 text-fg-3", className)}>
      {store.ratingCount > 0 ? (
        <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-amber">
          <Star className="size-3.5 fill-amber" />
          {ratingText(store.ratingAvg)}
        </span>
      ) : (
        <span className="shrink-0 font-medium text-lavender">Novidade</span>
      )}
      <span aria-hidden>·</span>
      <span className="truncate">{store.category.name}</span>
      <span aria-hidden>·</span>
      <span className="shrink-0">{store.neighborhood}</span>
    </span>
  );
}

function CouponBadge({ store, className }: { store: StoreCardData; className?: string }) {
  if (!store.couponCount) return null;
  const t = store.topCoupon;
  const label = t
    ? t.discountType === "FREE_DELIVERY"
      ? "Cupom de frete grátis"
      : t.discountType === "GIFT"
        ? "Cupom com brinde"
        : `Cupom ${discountHeadline(t.discountType, t.discountValue)}`
    : store.couponCount > 1
      ? `${store.couponCount} cupons`
      : "Cupom ativo";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-coral/14 px-2 py-0.5 text-[11.5px] font-semibold text-coral",
        !store.open && "opacity-60",
        className,
      )}
    >
      <TicketPercent className="size-3" />
      {label}
      {store.couponCount > 1 && store.topCoupon && <span className="font-medium opacity-70">+{store.couponCount - 1}</span>}
    </span>
  );
}

/** Card vertical (trilhos da home, grades de favoritos e "lojas parecidas") */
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
  return (
    <Tracked sponsored={sponsored} promotionId={promotionId} storeId={store.id} from={from} className={cn("h-full", className)}>
      <Link
        href={storeHref(store.slug, sponsored ? "AD" : from)}
        className={cn(
          "group relative flex h-full flex-col overflow-hidden rounded-[24px] border-[.5px] border-line-2 bg-card shadow-mat hover:border-fg-3/50 sm:hover:-translate-y-1",
          press,
        )}
      >
        <StoreCover
          coverUrl={store.coverUrl}
          color={store.brandColor}
          emoji={categoryEmoji(store.category)}
          className={cn("h-[104px] transition-[filter] duration-300", !store.open && "grayscale-[.7] brightness-[.7]")}
        >
          <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {sponsored && <SponsoredTag />}
              {!sponsored && store.isNew && (
                <span className="rounded-full bg-black/55 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[.1em] text-white backdrop-blur">
                  Novo
                </span>
              )}
              {!store.open && (
                <span className="rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                  Fechada
                </span>
              )}
            </div>
          </div>
        </StoreCover>
        <div className="relative flex flex-1 flex-col px-4 pb-4">
          <div className="-mt-8 mb-2">
            <StoreLogo
              name={store.name}
              logoUrl={store.logoUrl}
              color={store.brandColor}
              size={56}
              className="ring-[3px] ring-card transition-transform duration-300 ease-spring group-hover:-rotate-3"
            />
          </div>
          <h3 className="flex items-center gap-1 font-display text-[17px] font-bold leading-tight tracking-[-0.03em]">
            <span className="truncate">{store.name}</span>
            {store.verified && <BadgeCheck className="size-4 shrink-0 text-sky" aria-label="Loja verificada" />}
          </h3>
          <MetaLine store={store} className="mt-1 text-[12.5px]" />
          <DeliveryLine store={store} className="mt-1 text-[12.5px]" />
          {store.couponCount > 0 && (
            <div className="mt-auto pt-3">
              <CouponBadge store={store} />
            </div>
          )}
        </div>
      </Link>
    </Tracked>
  );
}

/**
 * Linha estilo iFood: logo 64px, nome + verificada, ★ · categoria · bairro,
 * tempo · taxa (entrega grátis em mint), selo de cupom. Fechadas ficam apagadas.
 */
export function StoreListRow({
  store,
  from,
  sponsored,
  promotionId,
  nameParts,
  className,
  children,
}: {
  store: StoreCardData;
  from: EventSource;
  sponsored?: boolean;
  promotionId?: string | null;
  /** nome com trechos realçados (busca) */
  nameParts?: HighlightPart[];
  className?: string;
  /** conteúdo extra abaixo (produtos encontrados etc.) */
  children?: ReactNode;
}) {
  const href = storeHref(store.slug, sponsored ? "AD" : from);
  return (
    <Tracked sponsored={sponsored} promotionId={promotionId} storeId={store.id} from={from} className={cn("min-w-0", className)}>
      <div className={cn("group/row relative rounded-[22px] hover:bg-card", press)}>
        <Link href={href} className="flex items-center gap-3.5 rounded-[22px] p-2.5 sm:p-3">
          <StoreAvatar store={store} size={64} dim={!store.open} />
          <div className="grid min-w-0 flex-1 gap-[3px] text-[13px] leading-tight">
            <div className="flex min-w-0 items-center gap-1">
              <h3
                className={cn(
                  "truncate font-display text-[16.5px] font-bold leading-[1.15] tracking-[-0.025em]",
                  !store.open && "text-fg-2",
                )}
              >
                {nameParts ? <Highlight parts={nameParts} /> : store.name}
              </h3>
              {store.verified && <BadgeCheck className="size-4 shrink-0 text-sky" aria-label="Loja verificada" />}
            </div>
            <MetaLine store={store} />
            <DeliveryLine store={store} />
            {(sponsored || store.couponCount > 0 || store.isNew) && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {sponsored && <SponsoredTag onDark={false} className="!bg-amber/15 !text-amber" />}
                <CouponBadge store={store} />
                {store.isNew && !sponsored && (
                  <span className="rounded-full bg-lavender/15 px-2 py-0.5 text-[11.5px] font-semibold text-lavender">Novo</span>
                )}
              </div>
            )}
          </div>
        </Link>
        {children}
      </div>
    </Tracked>
  );
}

/** Linha de resultado da busca: StoreListRow + produtos encontrados realçados */
export function StoreRow({ hit, from = "SEARCH" }: { hit: StoreHit; from?: EventSource }) {
  const showReason = hit.reason && !hit.matchedProducts.length;
  return (
    <StoreListRow
      store={hit}
      from={from}
      sponsored={hit.sponsored}
      promotionId={hit.promotionId}
      nameParts={hit.nameParts}
    >
      {(showReason || hit.matchedTags.length > 0) && (
        <div className="-mt-1 flex flex-wrap items-center gap-1.5 pb-2.5 pl-[88px] pr-3 sm:pl-[92px]">
          {showReason && <span className="text-[12px] text-fg-3">{hit.reason}</span>}
          {hit.matchedTags.map((t) => (
            <span key={t} className="rounded-full bg-amber/12 px-2 py-0.5 text-[11.5px] font-medium text-amber">
              {t}
            </span>
          ))}
        </div>
      )}
      {hit.matchedProducts.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-2.5 pb-3 sm:pl-[92px] sm:pr-3">
          {hit.matchedProducts.map((p) => (
            <Link
              key={p.id}
              href={storeHref(hit.slug, hit.sponsored ? "AD" : from, `p-${p.id}`)}
              className="flex w-[232px] shrink-0 items-center gap-2.5 rounded-2xl border-[.5px] border-line bg-sunken p-1.5 pr-3 text-[13px] transition-colors hover:border-line-2 hover:bg-raised"
            >
              <ProductThumb
                name={p.name}
                emoji={productEmoji(p, hit.category)}
                color={hit.category.color}
                className="size-11"
                rounded="rounded-xl"
              />
              <span className="grid min-w-0 flex-1 leading-tight">
                <Highlight parts={p.parts} className="truncate font-medium" />
                <Price price={p.price} promoPrice={p.promoPrice} className="text-[12.5px]" />
              </span>
            </Link>
          ))}
        </div>
      )}
    </StoreListRow>
  );
}
