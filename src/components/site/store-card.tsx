import Link from "next/link";
import type { ReactNode } from "react";
import { BadgePercent, Tag } from "lucide-react";
import { StoreDistance } from "./store-distance";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import type { StoreCardData } from "@/lib/queries/public";
import type { HighlightPart, StoreHit } from "@/lib/search";
import { promoLabel, promoOf } from "@/lib/price-type";
import { isMonthly } from "@/lib/list-price";
import { COURSE_EMOJI, productEmoji } from "@/lib/visuals";
import { VerifiedBadge } from "@/components/brand/verified-badge";
import { dealBadge } from "@/lib/deal-today";
import { closedByHours, unknownHours } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { pickupLabel } from "@/lib/verticals";
import { Dot, Highlight, Price, Rating, SponsoredTag, couponPillText, couponShort, deliveryParts } from "./bits";
import { AdTracker } from "./ad-tracker";
import { FavoriteButton } from "./favorite-button";
import { ItemArt } from "./item-art";
import { itemHref, storeHref } from "./item-href";

export { itemHref, storeHref };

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
  return <VerifiedBadge className={className} />;
}

/** "★ 4,8 • Pizza • 750 m • Centro" (distância só quando o aparelho sabe onde está) */
export function MetaLine({ store, className }: { store: StoreCardData; className?: string }) {
  return (
    // uma linha só: o que não cabe quebra para a segunda, escondida pela altura
    <p className={cn("flex h-[1.35em] min-w-0 flex-wrap content-start items-center overflow-hidden text-[12.5px] leading-[1.35] text-fg-2 sm:text-[13px]", className)}>
      {/* a categoria diz o que a loja é: só encurta quando nem ela cabe; a distância fica inteira */}
      <span className="flex min-w-0 max-w-full items-center">
        <Rating value={store.ratingAvg} count={store.ratingCount} className="shrink-0" />
        <Dot />
        <span className="min-w-0 truncate">{store.category.name}</span>
        <StoreDistance geo={store.geo} />
      </span>
      {/* o bairro encurta com reticências; com menos de 72px sobraria meia letra, e ele sai inteiro */}
      <span className="flex min-w-0 max-w-max flex-[1_1_72px] items-center">
        <Dot />
        <span className="min-w-0 truncate">{store.neighborhood}</span>
      </span>
    </p>
  );
}

/** loja sem entrega: retirada no balcão; serviço atende no local; garagem sem produtos não tem "retirar" */
const noDeliveryText = (store: StoreCardData) =>
  store.sellsVehicles && !store.pickupAvailable ? "Vende veículos" : store.kind === "service" ? pickupLabel(store.kind) : "Pra retirar";

/** "40–50 min • R$ 4,00" | "• R$ 4,00 a R$ 7,00" | "• Grátis" (verde) | retirada | pedidos pausados | fechada */
export function DeliveryLine({ store, className }: { store: StoreCardData; className?: string }) {
  const base = cn("flex min-w-0 items-center text-[12.5px] leading-[1.35] text-fg-2 sm:text-[13px]", className);
  if (closedByHours(store)) {
    return (
      <p className={base}>
        <span className="shrink-0">Fechada</span>
        <Dot />
        <span className="truncate">{store.openLabel}</span>
      </p>
    );
  }
  if (store.paused) {
    return (
      <p className={base}>
        <span className="shrink-0 font-medium text-amber-deep">Pedidos pausados</span>
        {store.pausedLabel && (
          <>
            <Dot />
            <span className="truncate">{store.pausedLabel}</span>
          </>
        )}
      </p>
    );
  }
  const d = deliveryParts(store);
  // a loja não informou o horário: não dizemos que está fechada (ela pode estar atendendo)
  if (unknownHours(store)) {
    return (
      <p className={base}>
        <span className="shrink-0">{store.deliveryAvailable ? (d.lead ?? "Faz entrega") : noDeliveryText(store)}</span>
        <Dot />
        <span className="truncate">horário não informado</span>
      </p>
    );
  }
  if (!store.deliveryAvailable) {
    return (
      <p className={base}>
        <span className="shrink-0">{noDeliveryText(store)}</span>
        <Dot />
        <span className="truncate">{store.openLabel.replace("Aberto ", "aberta ")}</span>
      </p>
    );
  }
  return (
    <p className={base}>
      <span className="shrink-0">{d.lead ?? "Faz entrega"}</span>
      {d.fee && (
        <>
          <Dot />
          <span className={cn("truncate", d.free && "text-mint")}>{d.fee}</span>
        </>
      )}
    </p>
  );
}

/** Pílula verde: a promoção do dia ("Hoje: R$ 5 OFF") ou, sem ela, "Cupom de R$ 8 disponível" */
export function OfferPill({ store, className }: { store: StoreCardData; className?: string }) {
  if (!store.couponCount && !store.todayDeal) return null;
  const Icon = store.todayDeal ? BadgePercent : Tag;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 text-[12px] font-medium leading-none text-mint sm:text-[12.5px]",
        closedByHours(store) && "opacity-70",
        className,
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0 sm:size-3.5" strokeWidth={2} />
      <span className="truncate">{store.todayDeal ?? couponPillText(store.topCoupon, store.couponCount, store.kind)}</span>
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
        className="press lift group relative flex h-full flex-col items-center rounded-[20px] bg-card px-1.5 pb-2.5 pt-3.5 text-center shadow-float sm:px-2.5 sm:pb-3 sm:pt-4"
      >
        {(store.todayDeal || store.topCoupon) && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-mint-soft py-[3px] pl-1.5 pr-2 text-[11px] font-semibold leading-none text-mint">
            {store.todayDeal ? <BadgePercent aria-hidden className="size-3" strokeWidth={2.2} /> : <Tag aria-hidden className="size-3" strokeWidth={2.2} />}
            {store.todayDeal ? (
              <>
                {/* o cartão é estreito: na tela só o valor, no leitor a frase toda */}
                <span aria-hidden>{dealBadge(store.todayDeal)}</span>
                <span className="sr-only">{store.todayDeal}</span>
              </>
            ) : (
              store.topCoupon && couponShort(store.topCoupon.discountType, store.topCoupon.discountValue, store.kind)
            )}
          </span>
        )}
        {sponsored && <SponsoredTag className="absolute right-2 top-1.5 max-sm:text-[11px] sm:!text-[10px]" />}
        <StoreAvatar store={store} size={52} dim={closedByHours(store)} className="mt-2.5 max-sm:size-11! max-sm:text-[16px]! sm:mt-1" />
        <h3 className="mt-1.5 flex w-full min-w-0 items-center justify-center gap-1 text-[13.5px] font-medium leading-snug text-ink sm:mt-2 sm:text-[14px]">
          {/* cartão estreito no celular: nome comprido usa duas linhas em vez de cortar */}
          <span className="max-sm:line-clamp-2 sm:truncate">{store.name}</span>
          {store.verified && <VerifiedMark className="size-3.5 max-sm:size-3.5" />}
        </h3>
        <p className="mt-0.5 flex max-w-full items-center justify-center text-[11.5px] leading-snug text-fg-2 sm:text-[12px]">
          {store.paused ? (
            <span className="font-medium text-amber-deep max-sm:line-clamp-2 sm:truncate">Pedidos pausados{store.pausedLabel ? ` · ${store.pausedLabel}` : ""}</span>
          ) : unknownHours(store) ? (
            <span className="truncate">Horário não informado</span>
          ) : !store.open ? (
            <span className="max-sm:line-clamp-2 sm:truncate">Fechada · {store.openLabel.replace(/^(Abre|Sem) /, (w) => w.toLowerCase())}</span>
          ) : store.deliveryAvailable ? (
            // "Grátis a R$ 7,00" não cabe ao lado do tempo no cartão estreito: desce inteiro para a segunda linha
            <span className="max-sm:line-clamp-2 sm:truncate">
              {d.lead ?? "Entrega"}
              {d.fee && (
                <>
                  <Dot className="px-1" />
                  <wbr />
                  <span className={cn("whitespace-nowrap", d.free && "text-mint")}>{d.fee}</span>
                </>
              )}
            </span>
          ) : (
            <span className="truncate">{noDeliveryText(store)}</span>
          )}
        </p>
        <p className="mt-0.5 flex max-w-full items-center justify-center text-[11.5px] leading-snug text-fg-3 sm:text-[12px]">
          <Rating value={store.ratingAvg} count={store.ratingCount} />
          <Dot className="px-1" />
          <span className="truncate">{store.category.name}</span>
        </p>
      </Link>
    </Tracked>
  );
}

/**
 * Linha estilo iFood (tela de busca): logo redondo (52px no celular, 64px no computador), nome, ★ • categoria •
 * bairro, tempo • taxa (Grátis em verde), pílula verde da promoção do dia ou do cupom e coração.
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
  // sem avaliações a linha da nota já diz "Novidade": a etiqueta não repete
  const newTag = store.isNew && store.ratingCount > 0;
  return (
    <Tracked sponsored={sponsored} promotionId={promotionId} storeId={store.id} from={from} className={cn("min-w-0", className)}>
      <div className="relative">
        <Link
          href={href}
          className={cn(
            "press group flex items-start gap-3 py-2 sm:gap-4 sm:py-3",
            favorite !== undefined && "pr-10",
          )}
        >
          <StoreAvatar store={store} size={64} dim={closedByHours(store)} className="max-sm:size-[52px]! max-sm:text-[19px]!" />
          <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5 sm:gap-[3px] sm:pt-px">
            <div className="flex min-w-0 items-center gap-1">
              <h3 className={cn("truncate text-[14px] font-medium leading-snug text-ink sm:text-[16px]", closedByHours(store) && "text-fg-2")}>
                {nameParts ? <Highlight parts={nameParts} /> : store.name}
              </h3>
              {store.verified && <VerifiedMark className="max-sm:size-3.5" />}
            </div>
            <MetaLine store={store} />
            <DeliveryLine store={store} />
            {(store.couponCount > 0 || store.todayDeal || sponsored || newTag) && (
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:mt-1.5">
                <OfferPill store={store} />
                {/* uma etiqueta por vez: promoção e cupom valem mais que "novidade" */}
                {newTag && !sponsored && !store.couponCount && !store.todayDeal && (
                  <span className="text-[12px] font-medium leading-none text-lavender sm:text-[12.5px]">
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
            className="hit absolute -right-2 top-1 sm:top-2"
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
      {showReason && <p className="-mt-1 pb-2 pl-16 text-[12px] text-fg-3 sm:-mt-1.5 sm:pb-3 sm:pl-20 sm:text-[12.5px]">{hit.reason}</p>}
      {hit.matchedProducts.length > 0 && (
        <div className="no-scrollbar -mr-4 flex gap-2.5 overflow-x-auto pb-3 pl-16 pr-4 pt-0.5 sm:mr-0 sm:gap-3 sm:pb-4 sm:pl-20 sm:pr-0">
          {hit.matchedProducts.map((p) => {
            const off = promoLabel(promoOf(p));
            return (
              <Link
                key={p.id}
                href={itemHref(hit.slug, hit.sponsored ? "AD" : from, p)}
                className="press group grid w-[100px] shrink-0 content-start gap-0.5 sm:gap-1 sm:w-[116px]"
              >
                <ItemArt
                  name={p.name}
                  imageUrl={p.imageUrl}
                  emoji={p.emoji ?? (isMonthly(p) ? COURSE_EMOJI : productEmoji(p, hit.category))}
                  className="zoom-media aspect-square w-full"
                  rounded="rounded-[10px]"
                  scale={0.58}
                  dim={closedByHours(hit)}
                >
                  {off && (
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-card/95 px-1.5 py-px text-[11px] font-semibold leading-[1.35] text-mint shadow-float">
                      {off}
                    </span>
                  )}
                </ItemArt>
                <Highlight parts={p.parts} className="mt-0.5 line-clamp-2 text-[12.5px] leading-[1.3] text-fg sm:mt-1 sm:text-[13px]" />
                <Price price={p.price} promoPrice={p.promoPrice} priceType={p.priceType} unit={p.unit} max={p.max} pack={p.pack} about={p.about} className="text-[13px]" />
              </Link>
            );
          })}
        </div>
      )}
    </StoreListRow>
  );
}
