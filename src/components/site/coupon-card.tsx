import Link from "next/link";
import { Clock } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { VIVID, type EventSource } from "@/lib/constants";
import { date, money } from "@/lib/format";
import type { CouponCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { CopyCodeButton } from "./copy-code-button";
import { storeHref } from "./store-card";

const PALETTE = [VIVID.amber, VIVID.lavender, VIVID.bone, VIVID.sky, "#9BE3C5", "#FFB3C7"];

export function discountHeadline(type: string, value: number) {
  if (type === "PERCENT") return `${value}% OFF`;
  if (type === "FIXED") return `${money(value).replace(",00", "")} OFF`;
  if (type === "FREE_DELIVERY") return "Frete grátis";
  return "Brinde";
}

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

/** Cupom em formato de "ticket" vívido */
export function CouponCard({
  coupon,
  index = 0,
  source = "COUPONS",
  className,
}: {
  coupon: CouponCardData;
  index?: number;
  source?: EventSource;
  className?: string;
}) {
  const bg = PALETTE[index % PALETTE.length];
  const soon = endsSoon(coupon.endsAt);
  return (
    <div
      className={cn(
        "relative flex flex-col rounded-[26px] p-5 text-ink shadow-vivid transition-transform duration-300 ease-spring hover:-translate-y-1",
        className,
      )}
      style={{ background: bg }}
    >
      {/* recortes do ticket */}
      <i className="absolute -left-2.5 top-[58%] size-5 rounded-full bg-bg" />
      <i className="absolute -right-2.5 top-[58%] size-5 rounded-full bg-bg" />

      <Link href={storeHref(coupon.store.slug, source)} className="flex items-center gap-2.5">
        <StoreLogo name={coupon.store.name} logoUrl={coupon.store.logoUrl} color={coupon.store.brandColor} size={30} />
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-medium uppercase tracking-[.12em] opacity-75">
          {coupon.store.name}
        </span>
      </Link>
      <div className="mt-4 font-display text-[34px] font-bold leading-none tracking-[-0.045em]">
        {discountHeadline(coupon.discountType, coupon.discountValue)}
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-[2.6em] text-[13.5px] font-medium leading-snug opacity-80">{coupon.title}</p>

      <div className="my-4 border-t-[1.5px] border-dashed border-black/15" />

      <CopyCodeButton code={coupon.code} storeId={coupon.store.id} couponId={coupon.id} source={source} className="w-full" />
      <div className="mt-3 flex items-center justify-between gap-2 text-[11.5px] font-medium opacity-70">
        <span className={cn("inline-flex items-center gap-1", soon && "font-semibold text-[#B42318] opacity-100")}>
          <Clock className="size-3" />
          {expiresLabel(coupon.endsAt)}
        </span>
        {coupon.minOrder ? <span>Mín. {money(coupon.minOrder)}</span> : <span>Sem pedido mínimo</span>}
      </div>
    </div>
  );
}
