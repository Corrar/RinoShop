import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { closedByHours, unknownHours } from "@/lib/hours";
import type { ProductTileData, StoreCardData } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Dot, Rating, deliveryParts } from "../bits";
import { FavoriteButton } from "../favorite-button";
import { ItemArt } from "../item-art";
import { storeHref } from "../item-href";
import { StoreAvatar, VerifiedMark } from "../store-card";
import { StoreDistance } from "../store-distance";
import { tinyCategory } from "./home-categories";

/** "40-50 min · Grátis" (aberta com entrega), "Aberta até 23:00", "Abre amanhã às 18:00" */
function When({ store }: { store: StoreCardData }) {
  if (store.open && store.deliveryAvailable) {
    const d = deliveryParts(store);
    return (
      <span className="truncate">
        {d.time ?? "Faz entrega"}
        {d.fee && (
          <>
            {" · "}
            <span className={cn(d.free && "font-medium text-mint")}>{d.fee}</span>
          </>
        )}
      </span>
    );
  }
  return <span className="truncate">{store.open ? store.openLabel.replace(/^Aberto/, "Aberta") : unknownHours(store) ? "Horário não informado" : store.openLabel}</span>;
}

/** nome, selo, "★ 5,0 · Beleza · Abre amanhã às 08:00" */
function StoreText({ store, benefit }: { store: StoreCardData; benefit?: string }) {
  return (
    <div className="grid min-w-0 flex-1 gap-0.5">
      <div className="flex min-w-0 items-center gap-1">
        <h3 className="truncate text-[14.5px] font-semibold leading-snug tracking-[-0.02em] text-ink sm:text-[15.5px]">{store.name}</h3>
        {store.verified && <VerifiedMark className="size-[15px]" />}
      </div>
      <p className="flex min-w-0 items-center text-[12.7px] leading-[1.35] text-fg-2">
        {store.ratingCount > 0 && (
          <>
            <Rating value={store.ratingAvg} count={store.ratingCount} />
            <Dot />
          </>
        )}
        <span className="shrink-0">{tinyCategory(store.category)}</span>
        <StoreDistance geo={store.geo} />
        <Dot />
        <When store={store} />
      </p>
      {benefit && <p className="truncate text-[12.7px] font-medium leading-[1.35] text-mint">{benefit}</p>}
    </div>
  );
}

/** Capa com as fotos da loja: três (uma grande e duas ao lado), duas iguais ou uma só */
function Cover({ store, photos }: { store: StoreCardData; photos: ProductTileData[] }) {
  return (
    <span
      className={cn(
        "grid h-[149px] gap-[5px] overflow-hidden rounded-[20px_20px_11px_11px] sm:h-[176px]",
        photos.length >= 3 && "grid-cols-[2.05fr_1fr] grid-rows-2",
        photos.length === 2 && "grid-cols-2",
      )}
    >
      {photos.slice(0, 3).map((p, i) => (
        <ItemArt
          key={p.id}
          name=""
          imageUrl={p.imageUrl}
          emoji={productEmoji(p, store.category)}
          className={cn("size-full min-h-0 min-w-0 [&>img]:scale-[1.12]", photos.length >= 3 && i === 0 && "row-span-2")}
          rounded="rounded-[11px]"
        />
      ))}
    </span>
  );
}

function ShowcaseCard({ store, photos, benefit, favorite }: { store: StoreCardData; photos: ProductTileData[]; benefit?: string; favorite: boolean }) {
  return (
    <div className="relative min-w-0">
      <Link href={storeHref(store.slug, "HOME")} className="press lift block h-full rounded-[26px] bg-card p-[7px] pb-0 shadow-float">
        <Cover store={store} photos={photos} />
        <div className="flex items-center gap-[11px] pb-[13px] pl-2 pr-11 pt-[11px]">
          <StoreAvatar store={store} size={44} />
          <StoreText store={store} benefit={benefit} />
        </div>
      </Link>
      <FavoriteButton storeId={store.id} initial={favorite} source="HOME" variant="plain" className="hit absolute bottom-3 right-2" />
    </div>
  );
}

/** Lojas ainda sem foto de produto: todas num cartão só, em linhas curtas */
function CompactList({ stores, benefits }: { stores: StoreCardData[]; benefits: Map<string, string> }) {
  return (
    <ul className="rounded-[24px] bg-card px-3.5 py-1 shadow-float sm:grid sm:grid-cols-2 sm:gap-x-8 sm:px-5 sm:py-2">
      {stores.map((s, i) => (
        <li key={s.id} className={cn("border-line", i > 0 && "border-t sm:border-t-0")}>
          <Link href={storeHref(s.slug, "HOME")} className="press flex items-center gap-3 py-[11px]">
            <StoreAvatar store={s} size={44} />
            <StoreText store={s} benefit={benefits.get(s.id)} />
            <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Lojas do Início: abertas primeiro. Dentro de cada grupo, as que têm foto ganham cartão com capa e as
 * outras ficam juntas numa lista curta.
 */
export function StoreShowcase({
  stores,
  photos,
  benefits,
  favoriteIds,
  limit,
  moreHref,
}: {
  stores: StoreCardData[];
  photos: Map<string, ProductTileData[]>;
  /** loja → "5% OFF na primeira compra" */
  benefits: Map<string, string>;
  favoriteIds: readonly string[];
  limit: number;
  moreHref: string;
}) {
  const ordered = [...stores.filter((s) => s.open), ...stores.filter(unknownHours), ...stores.filter(closedByHours)];
  const shown = ordered.slice(0, limit);
  const hidden = ordered.length - shown.length;
  const groups = [shown.filter((s) => s.open), shown.filter((s) => !s.open)].filter((g) => g.length);
  return (
    <div className="grid gap-3 sm:gap-4">
      {groups.map((g) => {
        const withPhoto = g.filter((s) => photos.get(s.id)?.length);
        const rest = g.filter((s) => !photos.get(s.id)?.length);
        return (
          <div key={g[0].open ? "abertas" : "outras"} className="grid gap-3 sm:gap-4">
            {withPhoto.length > 0 && (
              <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
                {withPhoto.map((s) => (
                  <ShowcaseCard key={s.id} store={s} photos={photos.get(s.id)!} benefit={benefits.get(s.id)} favorite={favoriteIds.includes(s.id)} />
                ))}
              </div>
            )}
            {rest.length > 0 && <CompactList stores={rest} benefits={benefits} />}
          </div>
        );
      })}
      {hidden > 0 && (
        <div className="mt-1 flex justify-center sm:mt-2">
          <Link
            href={moreHref}
            scroll={false}
            className="hit relative inline-flex h-10 items-center rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink sm:h-11 sm:px-5 sm:text-[14.5px]"
          >
            Ver mais lojas ({hidden})
          </Link>
        </div>
      )}
    </div>
  );
}
