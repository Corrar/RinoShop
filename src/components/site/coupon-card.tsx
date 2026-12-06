import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import { date, money } from "@/lib/format";
import type { CouponCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { discountHeadline } from "./bits";
import { CopyCodeButton } from "./copy-code-button";
import { storeHref } from "./store-card";

export { discountHeadline };

/** Faltam menos de 3 dias? */
export function endsSoon(endsAt: Date | null, now = Date.now()) {
  return Boolean(endsAt && new Date(endsAt).getTime() - now < 3 * 86_400_000);
}

export function expiresLabel(endsAt: Date | null) {
  if (!endsAt) return "Sem data para acabar";
  const days = Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return "Acaba hoje";
  if (days === 1) return "Acaba amanhã";
  if (days <= 7) return `Acaba em ${days} dias`;
  return `Até ${date(endsAt, { day: "2-digit", month: "short" })}`;
}

const TONES = {
  PERCENT: { bg: "bg-coral-soft", text: "text-coral", emoji: "🏷️" },
  FIXED: { bg: "bg-coral-soft", text: "text-coral", emoji: "💰" },
  FREE_DELIVERY: { bg: "bg-mint-soft", text: "text-mint", emoji: "🛵" },
  GIFT: { bg: "bg-[#F3ECFD]", text: "text-lavender", emoji: "🎁" },
} as const;

/** Valor grande do canhoto: "15% OFF", "R$ 20 OFF", "Frete grátis", "Brinde" */
function StubValue({ type, value }: { type: string; value: number }) {
  if (type === "PERCENT")
    return (
      <span className="flex items-start font-extrabold leading-none tracking-[-0.04em]">
        <span className="text-[28px]">{value}</span>
        <span className="ml-px mt-[3px] grid text-[13px] leading-[0.95] tracking-normal">
          <span>%</span>
          <span className="text-[10px]">OFF</span>
        </span>
      </span>
    );
  if (type === "FIXED")
    return (
      <span className="flex items-start font-extrabold leading-none tracking-[-0.04em]">
        <span className="mr-0.5 mt-[3px] text-[11px] tracking-normal">R$</span>
        <span className="text-[28px]">{Math.floor(value / 100)}</span>
        <span className="ml-0.5 mt-[3px] grid text-[10px] leading-[1.1] tracking-normal">
          {value % 100 > 0 && <span className="text-[12px]">,{String(value % 100).padStart(2, "0")}</span>}
          <span>OFF</span>
        </span>
      </span>
    );
  return (
    <span className="grid text-center text-[15px] font-extrabold leading-[1.05] tracking-[-0.02em]">
      {type === "FREE_DELIVERY" ? (
        <>
          <span>Frete</span>
          <span>grátis</span>
        </>
      ) : (
        <span>Brinde</span>
      )}
    </span>
  );
}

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
  const tone = TONES[coupon.discountType as keyof typeof TONES] ?? TONES.GIFT;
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
