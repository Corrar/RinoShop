import Link from "next/link";
import { groupByOpen, openNow, unknownHours } from "@/lib/hours";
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

/** "40–50 min · Grátis" (aberta com entrega), "Aberta até 23:00", "Pedidos pausados", "Abre amanhã às 18:00" */
function When({ store }: { store: StoreCardData }) {
  if (store.paused) return <span className="truncate font-medium text-amber-deep">Pedidos pausados</span>;
  if (store.open && store.deliveryAvailable) {
    const d = deliveryParts(store);
    return (
      <span className="truncate">
        {d.lead ?? "Faz entrega"}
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
    <div className="@container grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5">
      <div className="flex min-w-0 items-center gap-1">
        <h3 className="truncate text-[13.5px] font-semibold leading-snug tracking-[-0.02em] text-ink sm:text-[15.5px]">{store.name}</h3>
        {store.verified && <VerifiedMark className="size-[14px]" />}
      </div>
      <p className="flex min-w-0 items-center text-[11.7px] leading-[1.35] text-fg-2 @max-[190px]:text-[11.5px] @max-[190px]:tracking-tight sm:text-[12.7px]">
        {store.ratingCount > 0 && (
          <>
            <Rating value={store.ratingAvg} count={store.ratingCount} />
            <Dot />
          </>
        )}
        {/* falta espaço: o ramo encurta (e some no cartão estreito) antes da taxa e do horário */}
        <span className="contents @max-[232px]:hidden">
          <span className="min-w-[2.2em] shrink-[99] truncate">{tinyCategory(store.category)}</span>
          <StoreDistance geo={store.geo} />
          <Dot />
        </span>
        <When store={store} />
      </p>
      {benefit && <p className="truncate text-[11.7px] font-medium leading-[1.35] text-mint sm:text-[12.7px]">{benefit}</p>}
    </div>
  );
}

/** Capa com as fotos da loja: três (uma grande e duas ao lado), duas iguais ou uma só */
function Cover({ store, photos }: { store: StoreCardData; photos: ProductTileData[] }) {
  return (
    <span
      className={cn(
        "grid h-[122px] gap-1 overflow-hidden rounded-[17px_17px_10px_10px] sm:h-[176px] sm:gap-[5px] sm:rounded-[20px_20px_11px_11px]",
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
          sizes={photos.length >= 3 && i > 0 ? "(min-width: 640px) 160px, 34vw" : "(min-width: 640px) 400px, 100vw"}
          className={cn("size-full min-h-0 min-w-0 [&>img]:scale-[1.12]", photos.length >= 3 && i === 0 && "row-span-2")}
          rounded="rounded-[10px] sm:rounded-[11px]"
        />
      ))}
    </span>
  );
}

function ShowcaseCard({ store, photos, benefit, favorite }: { store: StoreCardData; photos: ProductTileData[]; benefit?: string; favorite: boolean }) {
  return (
    <div className="relative min-w-0">
      <Link href={storeHref(store.slug, "HOME")} className="press lift block h-full rounded-[22px] bg-card p-1.5 pb-0 shadow-float sm:rounded-[26px] sm:p-[7px] sm:pb-0">
        <Cover store={store} photos={photos} />
        <div className="flex items-center gap-2.5 pb-2.5 pl-1.5 pr-10 pt-[9px] sm:gap-[11px] sm:pb-[13px] sm:pl-2 sm:pr-11 sm:pt-[11px]">
          <StoreAvatar store={store} size={44} className="max-sm:size-[38px]! max-sm:text-[13.5px]!" />
          <StoreText store={store} benefit={benefit} />
        </div>
      </Link>
      <FavoriteButton storeId={store.id} initial={favorite} source="HOME" variant="plain" className="hit absolute bottom-2 right-1.5 sm:bottom-3 sm:right-2" />
    </div>
  );
}

/** Lojas ainda sem foto de produto: todas num cartão só, em linhas curtas */
function CompactList({ stores, benefits, favoriteIds }: { stores: StoreCardData[]; benefits: Map<string, string>; favoriteIds: readonly string[] }) {
  return (
    <ul className="rounded-[20px] bg-card px-3 py-0.5 shadow-float sm:grid sm:rounded-[24px] sm:grid-cols-2 sm:gap-x-8 sm:px-5 sm:py-2">
      {stores.map((s, i) => (
        <li key={s.id} className={cn("relative border-line", i > 0 && "border-t sm:border-t-0")}>
          <Link href={storeHref(s.slug, "HOME")} className="press flex items-center gap-2.5 py-[9px] pr-9 sm:gap-3 sm:py-[11px]">
            <StoreAvatar store={s} size={44} className="max-sm:size-[38px]! max-sm:text-[13.5px]!" />
            <StoreText store={s} benefit={benefits.get(s.id)} />
          </Link>
          <FavoriteButton storeId={s.id} initial={favoriteIds.includes(s.id)} source="HOME" variant="plain" className="hit absolute -right-1.5 top-1/2 -translate-y-1/2" />
        </li>
      ))}
    </ul>
  );
}

/**
 * Lojas do Início: abertas primeiro. Dentro de cada grupo, as que têm foto ganham cartão com capa e as
 * outras ficam juntas numa lista curta. Com uma ordem escolhida no filtro, tudo vira lista, na ordem pedida.
 */
export function StoreShowcase({
  stores,
  photos,
  benefits,
  favoriteIds,
  limit,
  moreHref,
  sorted,
}: {
  stores: StoreCardData[];
  photos: Map<string, ProductTileData[]>;
  /** loja → "5% OFF na primeira compra" */
  benefits: Map<string, string>;
  favoriteIds: readonly string[];
  limit: number;
  moreHref: string;
  /** o cliente escolheu a ordem (menor taxa, avaliação…) */
  sorted?: boolean;
}) {
  const covered = (s: StoreCardData) => !sorted && Boolean(photos.get(s.id)?.length);
  // com capa antes das sem capa já aqui: "Ver mais lojas" só acrescenta no fim
  const by = groupByOpen(stores);
  const ordered = [by.open, [...by.unknown, ...by.paused, ...by.closed]].flatMap((g) => [
    ...g.filter(covered),
    ...g.filter((s) => !covered(s)),
  ]);
  const shown = ordered.slice(0, limit);
  const hidden = ordered.length - shown.length;
  const groups = [shown.filter(openNow), shown.filter((s) => !openNow(s))].filter((g) => g.length);
  return (
    <div className="grid gap-2.5 sm:gap-4">
      {groups.map((g) => {
        const withPhoto = g.filter(covered);
        const rest = g.filter((s) => !covered(s));
        return (
          <div key={openNow(g[0]) ? "abertas" : "outras"} className="grid gap-2.5 sm:gap-4">
            {withPhoto.length > 0 && (
              <div className="stagger grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
                {withPhoto.map((s) => (
                  <ShowcaseCard key={s.id} store={s} photos={photos.get(s.id)!} benefit={benefits.get(s.id)} favorite={favoriteIds.includes(s.id)} />
                ))}
              </div>
            )}
            {rest.length > 0 && <CompactList stores={rest} benefits={benefits} favoriteIds={favoriteIds} />}
          </div>
        );
      })}
      {hidden > 0 && (
        <div className="mt-1 flex justify-center sm:mt-2">
          <Link
            href={moreHref}
            scroll={false}
            className="hit relative inline-flex h-9 items-center rounded-full border-[1.5px] border-ink px-4 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink sm:h-11 sm:px-5 sm:text-[14.5px]"
          >
            Ver mais lojas ({hidden})
          </Link>
        </div>
      )}
    </div>
  );
}
