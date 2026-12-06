import Link from "next/link";
import { Clock } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { EmojiArt } from "@/components/brand/illustration";
import { VIVID, type EventSource } from "@/lib/constants";
import { date, money } from "@/lib/format";
import type { CouponCardData } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { discountHeadline } from "./bits";
import { CopyCodeButton } from "./copy-code-button";
import { storeHref } from "./store-card";

export { discountHeadline };

const PALETTE = [VIVID.amber, VIVID.lavender, VIVID.bone, VIVID.sky, "#9BE3C5", "#FFB3C7"];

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

/** Cupom em formato de "ticket" vívido, com picote e recortes laterais */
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
        "group relative flex flex-col overflow-hidden rounded-[24px] text-ink shadow-vivid transition-transform duration-300 ease-spring hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        className,
      )}
      style={{ background: bg }}
    >
      {/* parte de cima: loja + desconto */}
      <div className="relative px-5 pb-4 pt-4">
        <EmojiArt
          emoji={categoryEmoji(coupon.store.category)}
          className="absolute right-3 top-11 rotate-[12deg] text-[54px] opacity-95 transition-transform duration-500 ease-spring group-hover:rotate-[4deg] group-hover:scale-105"
        />
        <Link href={storeHref(coupon.store.slug, source)} className="relative flex max-w-full items-center gap-2">
          <StoreLogo name={coupon.store.name} logoUrl={coupon.store.logoUrl} color={coupon.store.brandColor} size={28} />
          <span className="min-w-0 truncate text-[12.5px] font-semibold opacity-80 hover:opacity-100">{coupon.store.name}</span>
        </Link>
        <div className="relative mt-3.5 pr-12 font-display text-[32px] font-bold leading-none tracking-[-0.045em]">
          {discountHeadline(coupon.discountType, coupon.discountValue)}
        </div>
        <p className="relative mt-1.5 line-clamp-2 min-h-[2.6em] pr-10 text-[13px] font-medium leading-snug opacity-75">
          {coupon.title}
        </p>
      </div>

      {/* picote com recortes alinhados */}
      <div aria-hidden className="relative h-0">
        <i className="absolute -left-3 -top-3 size-6 rounded-full bg-bg" />
        <i className="absolute -right-3 -top-3 size-6 rounded-full bg-bg" />
        <div className="mx-5 border-t-[2px] border-dashed border-black/15" />
      </div>

      {/* parte de baixo: código + validade */}
      <div className="flex flex-1 flex-col px-5 pb-4 pt-4">
        <CopyCodeButton code={coupon.code} storeId={coupon.store.id} couponId={coupon.id} source={source} className="w-full" />
        <div className="mt-3 flex items-center justify-between gap-2 text-[11.5px] font-medium">
          <span className={cn("inline-flex items-center gap-1 opacity-70", soon && "font-semibold text-[#B42318] opacity-100")}>
            <Clock className="size-3" />
            {expiresLabel(coupon.endsAt)}
          </span>
          <span className="opacity-70">{coupon.minOrder ? `Mín. ${money(coupon.minOrder)}` : "Sem pedido mínimo"}</span>
        </div>
      </div>
    </div>
  );
}
