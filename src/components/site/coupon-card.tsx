import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import { money } from "@/lib/format";
import type { CouponCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { discountHeadline } from "./bits";
import { CopyCodeButton } from "./copy-code-button";
import { storeHref } from "./store-card";
import { COUPON_TONES, StubValue, endsSoon, expiresLabel } from "./coupon-stub";

export { discountHeadline, endsSoon, expiresLabel };

/**
 * Cupom estilo iFood: tíquete horizontal — canhoto colorido com ilustração 3D e
 * valor em destaque, picote com recortes e, à direita, loja, regra e código.
 */
export function CouponCard({
  coupon,
  source = "COUPONS",
  className,
}: {
  coupon: CouponCardData;
  /** mantido por compatibilidade (as cores não alternam mais) */
  index?: number;
  source?: EventSource;
  className?: string;
}) {
  const soon = endsSoon(coupon.endsAt);
  const tone = COUPON_TONES[coupon.discountType as keyof typeof COUPON_TONES] ?? COUPON_TONES.GIFT;
  const notch = "absolute left-[calc(92px-7px)] size-[14px] rounded-full border border-line-2 bg-bg";
  return (
    <div className={cn("relative flex rounded-[12px] border border-line-2 bg-card", className)}>
      {/* canhoto */}
      <div
        className={cn(
          "flex w-[92px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-l-[11px] px-2 py-3",
          tone.bg,
          tone.text,
        )}
      >
        <Emoji char={tone.emoji} className="text-[34px] drop-shadow-[0_6px_6px_rgb(0_0_0/.14)]" />
        <StubValue type={coupon.discountType} value={coupon.discountValue} />
      </div>

      {/* picote com recortes em cima e embaixo */}
      <i aria-hidden className={cn(notch, "-top-[7px] [clip-path:inset(50%_0_0_0)]")} />
      <i aria-hidden className={cn(notch, "-bottom-[7px] [clip-path:inset(0_0_50%_0)]")} />
      <i aria-hidden className="my-3 border-l border-dashed border-line-2" />

      <div className="flex min-w-0 flex-1 flex-col px-3 pb-3 pt-3 sm:px-3.5 sm:pb-3.5">
        <Link href={storeHref(coupon.store.slug, source)} className="group flex min-w-0 items-center gap-2">
          <StoreLogo name={coupon.store.name} logoUrl={coupon.store.logoUrl} color={coupon.store.brandColor} size={22} />
          <span className="truncate text-[13px] font-medium text-ink group-hover:underline">{coupon.store.name}</span>
          <ChevronRight className="-ml-1 size-3.5 shrink-0 text-fg-3" />
        </Link>
        <p className="mt-1.5 line-clamp-2 text-[14px] font-semibold leading-snug text-ink">{coupon.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-fg-2">
          <span className={cn("inline-flex items-center gap-1", soon && "font-medium text-coral")}>
            <Clock className="size-3.5" />
            {expiresLabel(coupon.endsAt)}
          </span>
          <span aria-hidden className="text-fg-3">•</span>
          <span>{coupon.minOrder ? `Mín. ${money(coupon.minOrder)}` : "Sem mínimo"}</span>
        </p>
        <span aria-hidden className="min-h-3 flex-1" />
        <CopyCodeButton
          code={coupon.code}
          storeId={coupon.store.id}
          couponId={coupon.id}
          source={source}
          className="w-full"
        />
      </div>
    </div>
  );
}
