import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, Tag } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import type { StoreCardData } from "@/lib/queries/public";
import type { HighlightPart, StoreHit } from "@/lib/search";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Dot, Highlight, Price, Rating, SponsoredTag, couponPillText, couponShort, deliveryParts } from "./bits";
import { AdTracker } from "./ad-tracker";
import { FavoriteButton } from "./favorite-button";
import { ItemArt } from "./item-art";

export const storeHref = (slug: string, from: EventSource, hash?: string) =>
  `/loja/${slug}?from=${from}${hash ? `#${hash}` : ""}`;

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

/** Logo redondo da loja (apagado quando fechada) */
export function StoreAvatar({
  store,
  size = 64,
  dim,
  className,
}: {
  store: Pick<StoreCardData, "name" | "logoUrl" | "brandColor">;
  size?: number;
  dim?: boolean;
  className?: string;
}) {
  return (
    <StoreLogo
      name={store.name}
      logoUrl={store.logoUrl}
      color={store.brandColor}
      size={size}
      className={cn("transition-[filter,opacity] duration-300", dim && "opacity-50 grayscale", className)}
    />
  );
}

/** Selo vermelho de loja verificada (como o "Super" do iFood) */
export function VerifiedMark({ className }: { className?: string }) {
  return (
    <BadgeCheck
      className={cn("size-4 shrink-0 fill-coral text-white", className)}
      strokeWidth={2.2}
      aria-label="Loja verificada"
    />
  );
}

/** "★ 4,8 • Pizza • Centro" */
export function MetaLine({ store, className }: { store: StoreCardData; className?: string }) {
  return (
    <p className={cn("flex min-w-0 items-center text-[13px] leading-[1.35] text-fg-2", className)}>
      <Rating value={store.ratingAvg} count={store.ratingCount} />
      <Dot />
      <span className="truncate">{store.category.name}</span>
      <Dot />
      <span className="shrink-0">{store.neighborhood}</span>
    </p>
  );
}

/** "40-50 min • R$ 4,00" | "• Grátis" (verde) | retirada | fechada */
export function DeliveryLine({ store, className }: { store: StoreCardData; className?: string }) {
  const base = cn("flex min-w-0 items-center text-[13px] leading-[1.35] text-fg-2", className);
  if (!store.open) {
    return (
      <p className={base}>
        <span className="shrink-0">Fechada</span>
        <Dot />
        <span className="truncate">{store.openLabel}</span>
      </p>
    );
  }
  const d = deliveryParts(store);
  if (!store.deliveryAvailable) {
    return (
      <p className={base}>
        <span className="shrink-0">Pra retirar</span>
        <Dot />
        <span className="truncate">{store.openLabel.replace("Aberto ", "aberta ")}</span>
      </p>
    );
  }
  return (
    <p className={base}>
      <span className="shrink-0">{d.time ?? "Faz entrega"}</span>
      {d.fee && (
        <>
          <Dot />
          <span className={cn("truncate", d.free && "text-mint")}>{d.fee}</span>
        </>
      )}
    </p>
  );
}

/** Pílula verde "🏷 Cupom de R$ 8 disponível" */
export function CouponPill({ store, className }: { store: StoreCardData; className?: string }) {
  if (!store.couponCount) return null;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-[4px] bg-mint-soft px-1.5 py-[3px] text-[12.5px] font-medium leading-none text-mint",
        !store.open && "opacity-70",
        className,
      )}
    >
      <Tag className="size-3.5 shrink-0 fill-mint text-white" strokeWidth={2} />
      <span className="truncate">{couponPillText(store.topCoupon, store.couponCount)}</span>
    </span>
  );
}

/**
 * Card "Lojas em destaque" (referência iFood): borda clara, selo verde do
 * cupom no canto, logo redondo centralizado, nome, tempo • taxa e nota.
 */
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
  const d = deliveryParts(store);
  return (
    <Tracked sponsored={sponsored} promotionId={promotionId} storeId={store.id} from={from} className={className}>
      <Link
        href={storeHref(store.slug, sponsored ? "AD" : from)}
        className="group relative flex h-full flex-col items-center rounded-[8px] border border-line-2 bg-card px-2.5 pb-3 pt-4 text-center transition-[border-color,box-shadow] duration-200 hover:border-fg-3/50 hover:shadow-mat"
      >
        {store.topCoupon && (
          <span className="absolute left-[-1px] top-[-1px] inline-flex items-center gap-1 rounded-br-[8px] rounded-tl-[8px] bg-mint py-[3px] pl-1.5 pr-2 text-[11.5px] font-semibold leading-none text-white">
            <Tag className="size-3 fill-white text-mint" strokeWidth={2.2} />
            {couponShort(store.topCoupon.discountType, store.topCoupon.discountValue)}
          </span>
        )}
        {sponsored && <SponsoredTag className="absolute right-2 top-1.5 !text-[10px]" />}
        <StoreAvatar store={store} size={52} dim={!store.open} className="mt-1" />
        <h3 className="mt-2 flex w-full min-w-0 items-center justify-center gap-1 text-[14px] font-medium leading-snug text-ink">
          <span className="truncate">{store.name}</span>
          {store.verified && <VerifiedMark className="size-3.5" />}
        </h3>
        <p className="mt-0.5 flex max-w-full items-center justify-center text-[12px] leading-snug text-fg-2">
          {!store.open ? (
            <span className="truncate">Fechada · {store.openLabel.replace(/^Abre /, "abre ")}</span>
          ) : store.deliveryAvailable ? (
            <>
              <span className="shrink-0">{d.time ?? "Entrega"}</span>
              {d.fee && (
                <>
                  <Dot className="px-1" />
                  <span className={cn("truncate", d.free && "text-mint")}>{d.fee}</span>
                </>
              )}
            </>
          ) : (
            <span className="truncate">Pra retirar</span>
          )}
        </p>
        <p className="mt-0.5 flex max-w-full items-center justify-center text-[12px] leading-snug text-fg-3">
          <Rating value={store.ratingAvg} count={store.ratingCount} className="text-[12px]" />
          <Dot className="px-1" />
          <span className="truncate">{store.category.name}</span>
        </p>
      </Link>
    </Tracked>
  );
}

/**
 * Linha estilo iFood (tela de busca): logo redondo 64px, nome, ★ • categoria •
 * bairro, tempo • taxa (Grátis em verde), pílula verde de cupom e coração.
 */
export function StoreListRow({
  store,
  from,
  sponsored,
  promotionId,
  nameParts,
  favorite,
  className,
  children,
}: {
  store: StoreCardData;
  from: EventSource;
  sponsored?: boolean;
  promotionId?: string | null;
  /** nome com trechos realçados (busca) */
  nameParts?: HighlightPart[];
  /** estado do coração; undefined = sem coração */
  favorite?: boolean;
  className?: string;
  /** conteúdo extra abaixo (produtos encontrados etc.) */
  children?: ReactNode;
}) {
  const href = storeHref(store.slug, sponsored ? "AD" : from);
  return (
    <Tracked sponsored={sponsored} promotionId={promotionId} storeId={store.id} from={from} className={cn("min-w-0", className)}>
      <div className="relative">
        <Link
          href={href}
          className={cn(
            "flex items-start gap-4 py-3 transition-opacity active:opacity-70",
            favorite !== undefined && "pr-10",
          )}
        >
          <StoreAvatar store={store} size={64} dim={!store.open} />
          <div className="grid min-w-0 flex-1 gap-[3px] pt-px">
            <div className="flex min-w-0 items-center gap-1">
              <h3 className={cn("truncate text-[16px] font-medium leading-snug text-ink", !store.open && "text-fg-2")}>
                {nameParts ? <Highlight parts={nameParts} /> : store.name}
              </h3>
              {store.verified && <VerifiedMark />}
            </div>
            <MetaLine store={store} />
            <DeliveryLine store={store} />
            {(store.couponCount > 0 || sponsored || store.isNew) && (
              <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <CouponPill store={store} />
                {store.isNew && !sponsored && (
                  <span className="rounded-[4px] bg-[#F3ECFD] px-1.5 py-[3px] text-[12.5px] font-medium leading-none text-lavender">
                    Novidade
                  </span>
                )}
                {sponsored && <SponsoredTag />}
              </div>
            )}
          </div>
        </Link>
        {favorite !== undefined && (
          <FavoriteButton
            storeId={store.id}
            initial={favorite}
            source={from}
            variant="plain"
            className="absolute -right-2 top-2"
          />
        )}
        {children}
      </div>
    </Tracked>
  );
}

/** Linha de resultado da busca: StoreListRow + itens encontrados em cards com foto/arte (como no iFood) */
export function StoreRow({ hit, from = "SEARCH", favorite }: { hit: StoreHit; from?: EventSource; favorite?: boolean }) {
  const showReason = hit.reason && !hit.matchedProducts.length;
  return (
    <StoreListRow
      store={hit}
      from={from}
      sponsored={hit.sponsored}
      promotionId={hit.promotionId}
      nameParts={hit.nameParts}
      favorite={favorite}
    >
      {showReason && <p className="-mt-1.5 pb-3 pl-20 text-[12.5px] text-fg-3">{hit.reason}</p>}
      {hit.matchedProducts.length > 0 && (
        <div className="no-scrollbar -mr-4 flex gap-3 overflow-x-auto pb-4 pl-20 pr-4 pt-0.5 sm:mr-0 sm:pr-0">
          {hit.matchedProducts.map((p) => {
            const off = p.promoPrice != null && p.promoPrice < p.price ? Math.round((1 - p.promoPrice / p.price) * 100) : 0;
            return (
              <Link
                key={p.id}
                href={storeHref(hit.slug, hit.sponsored ? "AD" : from, `p-${p.id}`)}
                className="group grid w-[108px] shrink-0 content-start gap-1 transition-opacity active:opacity-70 sm:w-[116px]"
              >
                <ItemArt
                  name={p.name}
                  emoji={productEmoji(p, hit.category)}
                  className="aspect-square w-full"
                  rounded="rounded-[10px]"
                  scale={0.58}
                  dim={!hit.open}
                >
                  {off > 0 && (
                    <span className="absolute left-1.5 top-1.5 rounded-[4px] bg-mint px-1 py-px text-[11px] font-semibold leading-[1.35] text-white">
                      -{off}%
                    </span>
                  )}
                </ItemArt>
                <Highlight parts={p.parts} className="mt-1 line-clamp-2 text-[13px] leading-[1.3] text-fg" />
                <Price price={p.price} promoPrice={p.promoPrice} className="text-[13px]" />
              </Link>
            );
          })}
        </div>
      )}
    </StoreListRow>
  );
}
