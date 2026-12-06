import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Star } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import type { PromotedStore } from "@/lib/queries/public";
import { cn, readableOn } from "@/lib/utils";
import { ratingText } from "./bits";
import { AdTracker } from "./ad-tracker";
import { storeHref } from "./store-card";

/** Card vívido de loja patrocinada (HOME_FEATURED / CATEGORY_TOP) */
export function FeaturedCard({
  promo,
  source,
  className,
  wide,
}: {
  promo: PromotedStore;
  source: EventSource;
  className?: string;
  wide?: boolean;
}) {
  const s = promo.store;
  const bg = promo.bgColor || s.brandColor;
  const fg = readableOn(bg);
  const dark = fg === "#0B0B0B";
  return (
    <AdTracker storeId={s.id} promotionId={promo.promotionId} source={source} className={cn("h-full", className)}>
      <Link
        href={storeHref(s.slug, "AD")}
        className={cn(
          "group relative flex h-full flex-col overflow-hidden rounded-[26px] p-5 shadow-vivid transition-transform duration-300 ease-spring hover:-translate-y-1",
          wide ? "min-h-[180px] sm:flex-row sm:items-center sm:gap-6 sm:p-6" : "min-h-[220px]",
        )}
        style={{ background: bg, color: fg }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage: `radial-gradient(${dark ? "rgb(0 0 0 / .2)" : "rgb(255 255 255 / .3)"} 1.1px, transparent 1.5px)`,
            backgroundSize: "16px 16px",
            maskImage: "linear-gradient(200deg, #000, transparent 60%)",
          }}
        />
        <div className={cn("relative flex items-start justify-between gap-3", wide && "sm:contents")}>
          <StoreLogo
            name={s.name}
            logoUrl={s.logoUrl}
            color={dark ? "#0B0B0B" : "#FFFFFF"}
            size={wide ? 64 : 52}
            className="transition-transform duration-300 ease-spring group-hover:-rotate-6"
          />
          <span
            className={cn(
              "rounded-full px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[.12em]",
              dark ? "bg-black/10" : "bg-white/20",
              wide && "sm:absolute sm:right-5 sm:top-5",
            )}
          >
            Patrocinado
          </span>
        </div>
        <div className={cn("relative mt-auto pt-6", wide && "sm:mt-0 sm:flex-1 sm:pt-0")}>
          <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[.12em] opacity-70">
            {s.category.name}
            {s.ratingCount > 0 && (
              <>
                <span>·</span>
                <Star className="size-3 fill-current" />
                {ratingText(s.ratingAvg)}
              </>
            )}
          </div>
          <h3 className="mt-1.5 flex items-center gap-1.5 font-display text-[24px] font-bold leading-none tracking-[-0.045em]">
            <span className="truncate">{s.name}</span>
            {s.verified && <BadgeCheck className="size-5 shrink-0 opacity-80" />}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-[13.5px] font-medium opacity-75">{promo.subtitle || s.tagline}</p>
          <div className="mt-4 flex items-center justify-between gap-3 text-[12.5px] font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <i className={cn("size-1.5 rounded-full", s.open ? "bg-current" : "bg-current opacity-40")} />
              {s.open ? "Aberto agora" : s.openLabel}
            </span>
            <span
              className={cn(
                "grid size-9 place-items-center rounded-full transition-transform duration-300 ease-spring group-hover:-rotate-45",
                dark ? "bg-ink text-white" : "bg-white text-ink",
              )}
            >
              <ArrowUpRight className="size-4" />
            </span>
          </div>
        </div>
      </Link>
    </AdTracker>
  );
}
