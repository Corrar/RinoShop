import Link from "next/link";
import { Clock } from "lucide-react";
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

/** Cupom estilo iFood: cartão branco com borda, valor em destaque, picote e código para copiar */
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
  const free = coupon.discountType === "FREE_DELIVERY";
  return (
    <div className={cn("relative flex flex-col rounded-[8px] border border-line-2 bg-card", className)}>
      <div className="px-4 pb-3.5 pt-3.5">
        <Link href={storeHref(coupon.store.slug, source)} className="flex min-w-0 items-center gap-2.5">
          <StoreLogo name={coupon.store.name} logoUrl={coupon.store.logoUrl} color={coupon.store.brandColor} size={36} />
          <span className="grid min-w-0 leading-tight">
            <span className="truncate text-[14px] font-medium text-ink hover:underline">{coupon.store.name}</span>
            <span className="truncate text-[12px] text-fg-2">{coupon.store.category.name}</span>
          </span>
        </Link>
        <div className={cn("mt-3 text-[22px] font-bold leading-none tracking-[-0.01em]", free ? "text-mint" : "text-coral")}>
          {discountHeadline(coupon.discountType, coupon.discountValue)}
        </div>
        <p className="mt-1.5 line-clamp-2 min-h-[2.6em] text-[13.5px] leading-snug text-fg-2">{coupon.title}</p>
      </div>

      {/* picote com recortes laterais */}
      <div aria-hidden className="relative h-0">
        <i className="absolute -left-[7px] -top-[7px] size-[14px] rounded-full border border-line-2 bg-bg [clip-path:inset(0_0_0_50%)]" />
        <i className="absolute -right-[7px] -top-[7px] size-[14px] rounded-full border border-line-2 bg-bg [clip-path:inset(0_50%_0_0)]" />
        <div className="mx-4 border-t border-dashed border-line-2" />
      </div>

      <div className="flex flex-1 flex-col px-4 pb-3.5 pt-3.5">
        <CopyCodeButton code={coupon.code} storeId={coupon.store.id} couponId={coupon.id} source={source} className="w-full" />
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px] text-fg-2">
          <span className={cn("inline-flex items-center gap-1", soon && "font-medium text-coral")}>
            <Clock className="size-3.5" />
            {expiresLabel(coupon.endsAt)}
          </span>
          <span>{coupon.minOrder ? `Pedido mín. ${money(coupon.minOrder)}` : "Sem pedido mínimo"}</span>
        </div>
      </div>
    </div>
  );
}
