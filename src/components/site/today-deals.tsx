import Link from "next/link";
import { StoreLogo } from "@/components/brand/store-visuals";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { dealRule } from "@/lib/deal";
import { endsText } from "@/lib/deal-today";
import { closedByHours } from "@/lib/hours";
import type { TodayDeal } from "@/lib/queries/deals";
import { cn } from "@/lib/utils";
import { storeHref } from "./item-href";
import { Rail } from "./rail";
import { glue, hoje } from "./store/deal-view";
import { DealTile } from "./store/product-bits";

/** Página de cupons, no topo: as promoções que valem hoje na cidade. O desconto entra sozinho, então o cartão só leva à loja */
export function TodayDeals({ deals, className }: { deals: TodayDeal[]; className?: string }) {
  if (!deals.length) return null;
  const card = (d: TodayDeal) => <TodayDealCard key={d.deal.id} item={d} />;
  return (
    <section aria-labelledby="promocoes-title" className={className}>
      <h2 id="promocoes-title" className="text-[16px] font-semibold tracking-[-0.02em] text-ink sm:text-[22px] sm:tracking-[-0.03em] md:text-[26px]">
        Promoções de hoje
      </h2>
      <p className="mb-2 mt-0.5 text-[12.5px] text-fg-2 sm:mb-3 sm:text-[13.5px]">A promoção entra sozinha na sacola.</p>
      {deals.length > 1 ? (
        <Rail className="gap-2.5 pb-3 pt-0.5 sm:gap-3 [&>*]:w-[90%] [&>*]:max-w-[380px] [&>*]:shrink-0 [&>*]:snap-start">{deals.map(card)}</Rail>
      ) : (
        <div className="max-w-[440px]">{card(deals[0])}</div>
      )}
    </section>
  );
}

function TodayDealCard({ item: { deal: d, live, ends, store } }: { item: TodayDeal }) {
  const closed = closedByHours(store);
  const { badge, when } = hoje(d);
  return (
    <Link href={storeHref(store.slug, "COUPONS")} className="press flex gap-3 rounded-[20px] bg-card p-2.5 shadow-float sm:gap-4 sm:p-3">
      {d.imageUrl ? (
        <span className="relative block aspect-[1200/1312] w-[46%] max-w-[180px] shrink-0 self-start overflow-hidden rounded-[14px] bg-sunken">
          {/* a arte aparece inteira; ela mesma, desfocada, completa a moldura quando a forma é outra */}
          <UploadedImage src={d.imageUrl} alt="" sizes="180px" className="scale-125 object-cover opacity-70 blur-xl" fallback={<DealTile deal={d} kind={store.kind} className="absolute inset-0" />} />
          <UploadedImage src={d.imageUrl} alt="" sizes="180px" className="object-contain" />
        </span>
      ) : (
        <DealTile deal={d} kind={store.kind} className="w-[92px] shrink-0 self-stretch rounded-[14px] py-4 sm:w-[112px]" />
      )}
      <span className="flex min-w-0 flex-1 flex-col items-start py-0.5 pr-1">
        <span className="flex max-w-full items-center gap-1.5">
          <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={20} className="text-[7.5px]!" />
          <span className="truncate text-[12.5px] font-medium text-fg-2 sm:text-[13px]">{store.name}</span>
        </span>
        <span className="mt-1.5 line-clamp-2 text-[15.5px] font-semibold leading-[1.2] text-ink [overflow-wrap:anywhere] sm:text-[17px]">{d.title}</span>
        <span className="mt-1 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere] sm:text-[13.5px]">{glue(dealRule(d, store.kind))}</span>
        <span aria-hidden className="min-h-2 flex-1" />
        <span className={cn("text-[12px] leading-snug sm:text-[12.5px]", closed || !live ? "font-medium text-amber-deep" : "text-fg-3")}>
          {closed ? store.openLabel : live ? (ends ? endsText(ends) : (when ?? badge)) : `Começa às ${d.from}`}
        </span>
      </span>
    </Link>
  );
}
