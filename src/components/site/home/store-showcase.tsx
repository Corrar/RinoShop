import Link from "next/link";
import { TicketPercent } from "lucide-react";
import { groupByOpen, unknownHours } from "@/lib/hours";
import type { StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { Dot, Rating, deliveryParts } from "../bits";
import { FavoriteButton } from "../favorite-button";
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

/** Uma loja por linha: logo grande, nome, nota e ramo, prazo e taxa (ou quando abre) e o benefício */
function StoreRow({ store, benefit, favorite }: { store: StoreCardData; benefit?: string; favorite: boolean }) {
  return (
    <li className="relative min-w-0">
      <Link href={storeHref(store.slug, "HOME")} className="press flex items-center gap-3.5 rounded-[20px] py-[11px] pr-12 sm:gap-4">
        <StoreAvatar store={store} size={76} />
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-[3px] text-[13px] leading-[1.35] text-fg-2 sm:text-[13.5px]">
          <div className="flex min-w-0 items-center gap-1">
            <h3 className="truncate text-[15px] font-semibold leading-snug tracking-[-0.02em] text-ink sm:text-[16px]">{store.name}</h3>
            {store.verified && <VerifiedMark className="size-[15px]" />}
          </div>
          <p className="flex min-w-0 items-center">
            {store.ratingCount > 0 && (
              <>
                <Rating value={store.ratingAvg} count={store.ratingCount} />
                <span className="ml-1 shrink-0 text-fg-3">({store.ratingCount})</span>
                <Dot />
              </>
            )}
            <span className="min-w-0 truncate">{tinyCategory(store.category)}</span>
            <StoreDistance geo={store.geo} />
          </p>
          <p className="flex min-w-0">
            <When store={store} />
          </p>
          {benefit && (
            <p className="mt-1 inline-flex max-w-full items-center gap-1 justify-self-start rounded-full bg-mint-soft px-2 py-[3px] text-[11.5px] font-semibold leading-tight text-mint sm:text-[12px]">
              <TicketPercent className="size-3 shrink-0" strokeWidth={2.4} aria-hidden />
              <span className="truncate">{benefit}</span>
            </p>
          )}
        </div>
      </Link>
      <FavoriteButton storeId={store.id} initial={favorite} source="HOME" variant="plain" className="hit absolute! -right-1.5 top-1/2 -translate-y-1/2" />
    </li>
  );
}

/** Lojas do Início, em linhas: abertas primeiro. As fotos dos produtos ficam nas prateleiras, mais acima. */
export function StoreShowcase({
  stores,
  benefits,
  favoriteIds,
  limit,
  moreHref,
}: {
  stores: StoreCardData[];
  /** loja → "5% OFF na primeira compra" */
  benefits: Map<string, string>;
  favoriteIds: readonly string[];
  limit: number;
  moreHref: string;
}) {
  const by = groupByOpen(stores);
  const ordered = [...by.open, ...by.unknown, ...by.paused, ...by.closed];
  const shown = ordered.slice(0, limit);
  const hidden = ordered.length - shown.length;
  return (
    <>
      <ul className="stagger grid grid-cols-[minmax(0,1fr)] sm:grid-cols-2 sm:gap-x-8 sm:gap-y-2 xl:grid-cols-3">
        {shown.map((s) => (
          <StoreRow key={s.id} store={s} benefit={benefits.get(s.id)} favorite={favoriteIds.includes(s.id)} />
        ))}
      </ul>
      {hidden > 0 && (
        <div className="mt-4 flex justify-center sm:mt-6">
          <Link
            href={moreHref}
            scroll={false}
            className="hit relative inline-flex h-9 items-center rounded-full border-[1.5px] border-ink px-4 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink sm:h-11 sm:px-5 sm:text-[14.5px]"
          >
            Ver mais lojas ({hidden})
          </Link>
        </div>
      )}
    </>
  );
}
