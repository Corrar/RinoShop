import { Bike, Clock, MapPin, MessageCircle, Phone, ShoppingBag, Star } from "lucide-react";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { CategoryIcon } from "@/components/brand/category-icon";
import { LiveDot } from "@/components/ui/badge";
import { openState } from "@/lib/hours";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PreviewStore = {
  name: string;
  tagline: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  brandColor: string;
  categoryName: string;
  categoryIcon: string;
  neighborhood: string;
  openingHours: string;
  ratingAvg: number;
  ratingCount: number;
  priceLevel: number;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryFee: number | null;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  tags: string[];
  verified?: boolean;
};

function deliveryText(s: PreviewStore) {
  if (!s.deliveryAvailable) return s.pickupAvailable ? "Só retirada" : null;
  const time =
    s.deliveryTimeMin && s.deliveryTimeMax
      ? `${s.deliveryTimeMin}–${s.deliveryTimeMax} min`
      : s.deliveryTimeMin
        ? `${s.deliveryTimeMin} min`
        : null;
  const fee = s.deliveryFee == null ? null : s.deliveryFee === 0 ? "Entrega grátis" : money(s.deliveryFee);
  return [time, fee].filter(Boolean).join(" · ") || "Faz entrega";
}

/** Card como aparece na listagem do app (início, busca, categorias) */
export function StoreListingPreview({ store, className }: { store: PreviewStore; className?: string }) {
  const open = openState(store.openingHours);
  const delivery = deliveryText(store);
  const name = store.name.trim() || "Nome da sua loja";
  return (
    <article className={cn("overflow-hidden rounded-3xl border-[.5px] border-line-2 bg-card shadow-mat", className)}>
      <StoreCover coverUrl={store.coverUrl} color={store.brandColor} className="h-28">
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
          <LiveDot color={open.open ? "var(--color-mint)" : "var(--color-fg-3)"} />
          {open.open ? "Aberto" : "Fechado"}
        </span>
      </StoreCover>
      <div className="relative px-4 pb-4">
        <StoreLogo
          name={name}
          logoUrl={store.logoUrl}
          color={store.brandColor}
          size={54}
          className="-mt-7 ring-4 ring-card"
        />
        <div className="mt-2 flex items-start justify-between gap-2">
          <h3 className="min-w-0 truncate font-display text-[17px] font-semibold tracking-tight">{name}</h3>
          {store.ratingCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-amber">
              <Star className="size-3.5 fill-current" />
              {store.ratingAvg.toFixed(1).replace(".", ",")}
            </span>
          )}
        </div>
        <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
          <CategoryIcon name={store.categoryIcon} className="size-3.5" />
          {store.categoryName} · {store.neighborhood || "Centro"} · {"$".repeat(store.priceLevel)}
        </p>
        {store.tagline && <p className="mt-1.5 line-clamp-2 text-[13px] text-fg-2">{store.tagline}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
          {delivery && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-fg-2">
              {store.deliveryAvailable ? <Bike className="size-3" /> : <ShoppingBag className="size-3" />}
              {delivery}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-fg-2">
            <Clock className="size-3" />
            {open.label}
          </span>
        </div>
      </div>
    </article>
  );
}

/** Topo da página da loja (/loja/[slug]) */
export function StoreHeaderPreview({ store, className }: { store: PreviewStore; className?: string }) {
  const open = openState(store.openingHours);
  const name = store.name.trim() || "Nome da sua loja";
  return (
    <article className={cn("overflow-hidden rounded-3xl border-[.5px] border-line-2 bg-bg shadow-mat", className)}>
      <StoreCover coverUrl={store.coverUrl} color={store.brandColor} className="h-32">
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/20 to-transparent" />
      </StoreCover>
      <div className="relative -mt-10 px-4 pb-4">
        <StoreLogo name={name} logoUrl={store.logoUrl} color={store.brandColor} size={68} className="ring-4 ring-bg" />
        <h3 className="mt-2.5 font-display text-[22px] font-bold leading-tight tracking-[-0.035em]">{name}</h3>
        {store.tagline && <p className="mt-1 text-[13.5px] text-fg-2">{store.tagline}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-3">
          <span className="inline-flex items-center gap-1.5">
            <LiveDot color={open.open ? "var(--color-mint)" : "var(--color-fg-3)"} />
            {open.label}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3" />
            {store.neighborhood || "Centro"}
          </span>
          {store.ratingCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star className="size-3 fill-amber text-amber" />
              {store.ratingAvg.toFixed(1).replace(".", ",")} ({store.ratingCount})
            </span>
          )}
        </div>
        {store.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {store.tags.slice(0, 5).map((t) => (
              <span key={t} className="rounded-full bg-sunken px-2.5 py-0.5 text-[11.5px] text-fg-2">
                {t}
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
          <span
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold"
            style={{ background: "#25D366", color: "#0B0B0B" }}
          >
            <MessageCircle className="size-4" /> Chamar no WhatsApp
          </span>
          <span className="grid size-10 place-items-center rounded-full bg-sunken text-fg-2">
            <Phone className="size-4" />
          </span>
        </div>
      </div>
    </article>
  );
}
