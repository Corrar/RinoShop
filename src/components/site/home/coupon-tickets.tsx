import Link from "next/link";
import type { CSSProperties } from "react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { benefitRule, benefitValue } from "@/lib/coupon-benefit";
import type { CouponCardData } from "@/lib/queries/public";
import { storeZone } from "@/lib/store-zone";
import { Rail } from "../bits";
import { expiresLabel } from "../coupon-stub";
import { ItemArt } from "../item-art";
import { storeHref } from "../item-href";

/** distância do picote até a borda direita */
const NOTCH = 80;
const punch = (y: string) => `radial-gradient(circle 7px at calc(100% - ${NOTCH}px) ${y}, #0000 97%, #000)`;
const MASK = `${punch("0")} top / 100% 51% no-repeat, ${punch("100%")} bottom / 100% 51% no-repeat`;

/** "Cupons para usar": tíquete branco com foto da loja, valor e "Usar" (abre a loja; o cupom já está lá) */
export function CouponTickets({ coupons, photos }: { coupons: CouponCardData[]; photos: Map<string, string | null> }) {
  return (
    <Rail className="gap-2.5 pb-5 -mb-4">
      {coupons.map((c) => {
        const rule = benefitRule(c);
        const note = rule ?? expiresLabel(c.endsAt, undefined, storeZone(c.store.state));
        const photo = photos.get(c.id);
        return (
          // a sombra fica no pai: o recorte do picote cortaria a sombra do próprio tíquete
          <div key={c.id} className="shrink-0 snap-start [filter:drop-shadow(0_4px_10px_rgb(20_18_10/.07))]">
            <Link
              href={storeHref(c.store.slug, "COUPONS")}
              aria-label={`${benefitValue(c, c.store.kind)}${rule ? ` ${rule}` : ""} em ${c.store.name}${rule ? "" : `, ${note}`}. Usar`}
              className="press relative flex h-[78px] focus-visible:-outline-offset-4 w-[min(284px,calc(100vw-36px))] items-center gap-2.5 rounded-[19px] bg-card py-2 pl-2 pr-3"
              style={{ mask: MASK, WebkitMask: MASK } as CSSProperties}
            >
              {photo ? (
                <ItemArt name="" imageUrl={photo} emoji="🎟️" className="size-[62px] [&>img]:scale-110" rounded="rounded-[13px]" sizes="69px" />
              ) : (
                <span className="grid size-[62px] shrink-0 place-items-center rounded-[13px] bg-sunken">
                  <StoreLogo name={c.store.name} logoUrl={c.store.logoUrl} color={c.store.brandColor} size={40} />
                </span>
              )}
              <span className="grid min-w-0 flex-1 leading-[1.3]">
                <span className="truncate text-[11.5px] text-fg-2">{c.store.name}</span>
                <b className="truncate text-[15px] font-bold tracking-[-0.04em] text-ink">{benefitValue(c, c.store.kind)}</b>
                <span className="truncate text-[11.5px] text-fg-2 first-letter:uppercase">{note}</span>
              </span>
              <span aria-hidden className="absolute inset-y-3 border-l-2 border-dotted border-line-2" style={{ right: NOTCH - 1 }} />
              <span aria-hidden className="ml-2.5 grid h-8 shrink-0 place-items-center rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-on-ink">
                Usar
              </span>
            </Link>
          </div>
        );
      })}
    </Rail>
  );
}
