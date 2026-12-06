import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Star } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { EmojiArt } from "@/components/brand/illustration";
import type { EventSource } from "@/lib/constants";
import type { PromotedStore } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn, readableOn } from "@/lib/utils";
import { deliveryParts, ratingText } from "./bits";
import { AdTracker } from "./ad-tracker";
import { storeHref } from "./store-card";

/** Card vívido de loja patrocinada (HOME_FEATURED / CATEGORY_TOP) com ilustração da categoria */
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
  const d = deliveryParts(s);
  return (
    <AdTracker storeId={s.id} promotionId={promo.promotionId} source={source} className={cn("h-full", className)}>
      <Link
        href={storeHref(s.slug, "AD")}
        className={cn(
          "group relative isolate flex h-full flex-col overflow-hidden rounded-[26px] p-5 shadow-vivid",
          "transition-transform duration-300 ease-spring hover:-translate-y-1 active:scale-[.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
          wide ? "min-h-[176px] sm:p-6" : "min-h-[212px]",
        )}
        style={{ background: bg, color: fg }}
      >
        <div
          className="pointer-events-none absolute inset-0 -z-10 opacity-40"
          style={{
            backgroundImage: `radial-gradient(${dark ? "rgb(0 0 0 / .2)" : "rgb(255 255 255 / .3)"} 1.1px, transparent 1.5px)`,
            backgroundSize: "16px 16px",
            maskImage: "linear-gradient(200deg, #000, transparent 60%)",
          }}
        />
        <div className="absolute -right-8 -top-10 -z-10 size-40 rounded-full bg-white/25" />
        <EmojiArt
          emoji={categoryEmoji(s.category)}
          className={cn(
            "absolute -z-10 rotate-[12deg] transition-transform duration-500 ease-spring group-hover:rotate-[4deg] group-hover:scale-110 motion-reduce:transition-none",
            wide ? "right-5 top-4 text-[84px] sm:right-8 sm:text-[96px]" : "right-3 top-3 text-[70px]",
          )}
        />
        <div className="flex items-center gap-2.5">
          <StoreLogo
            name={s.name}
            logoUrl={s.logoUrl}
            color={dark ? "#0B0B0B" : "#FFFFFF"}
            size={wide ? 56 : 48}
            className="transition-transform duration-300 ease-spring group-hover:-rotate-6"
          />
          <span
            className={cn(
              "rounded-full px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[.12em]",
              dark ? "bg-black/10" : "bg-white/20",
            )}
          >
            Patrocinado
          </span>
        </div>
        <div className="mt-auto pt-5">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[.12em] opacity-70">
            <span className="truncate">{s.category.name}</span>
            {s.ratingCount > 0 && (
              <>
                <span>·</span>
                <Star className="size-3 shrink-0 fill-current" />
                {ratingText(s.ratingAvg)}
              </>
            )}
          </div>
          <h3 className="mt-1.5 flex items-center gap-1.5 font-display text-[23px] font-bold leading-none tracking-[-0.045em]">
            <span className="truncate">{s.name}</span>
            {s.verified && <BadgeCheck className="size-5 shrink-0 opacity-80" />}
          </h3>
          <p className="mt-1.5 line-clamp-1 text-[13px] font-medium opacity-75">{promo.subtitle || s.tagline}</p>
          <div className="mt-3.5 flex items-center justify-between gap-3 text-[12.5px] font-semibold">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <i className={cn("size-1.5 shrink-0 rounded-full bg-current", !s.open && "opacity-40")} />
              <span className="truncate">
                {s.open ? (d.time ? `Aberto · ${d.time}` : "Aberto agora") : s.openLabel}
              </span>
            </span>
            <span
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-full transition-transform duration-300 ease-spring group-hover:-rotate-45",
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
