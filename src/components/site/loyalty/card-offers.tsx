"use client";

import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { buttonClass } from "@/components/ui/button";
import { moreCardsText, STAMP_RULE, type CardOffer } from "@/lib/loyalty-wallet";

/* Lojas da cidade com cartão fidelidade que a pessoa ainda não tem: no Perfil (as primeiras, para quem não tem nenhum
   cartão; uma linha embaixo da pilha, para quem já tem) e no fim da carteira. O toque abre o cartão da loja (/loja/[slug]/cartao), que guarda na Carteira do Google e leva ao pedido. */

export function OfferRows({ offers }: { offers: CardOffer[] }) {
  return (
    <ul className="grid gap-2">
      {offers.map((o) => (
        <li key={o.id}>
          <Link href={o.href} className="cw-row flex min-h-[64px] items-center gap-3.5 rounded-[22px] px-3.5 py-2.5 transition-transform active:scale-[.985]" style={{ "--cw": o.color } as CSSProperties}>
            <span aria-hidden className="shrink-0">
              <StoreLogo name={o.name} logoUrl={o.logoUrl} color={o.color} size={42} />
            </span>
            <span className="grid min-w-0 flex-1 leading-tight">
              <b className="line-clamp-2 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{o.name}</b>
              <span className="mt-0.5 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere] [text-wrap:pretty]">{o.promise}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-fg-2" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function OffersSheet({ offers, title, open, onClose }: { offers: CardOffer[]; title: string; open: boolean; onClose: () => void }) {
  const id = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={id}>
      <SheetHeader title={title} titleId={id} onClose={onClose} />
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3.5 sm:px-5">
        <p className="mb-3 px-1 text-[13px] leading-snug text-fg-2">Toque na loja para ver o cartão. {STAMP_RULE}</p>
        <OfferRows offers={offers} />
      </div>
    </Sheet>
  );
}

/** Embaixo da pilha de quem já tem cartão: quantas lojas ainda dá para juntar selo */
export function MoreOffers({ offers, city }: { offers: CardOffer[]; city: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="mt-3.5 flex min-h-12 w-full items-center gap-3 border-t border-line pt-3.5 text-left transition-opacity active:opacity-70">
        <span aria-hidden className="flex shrink-0 gap-1">
          {offers.slice(0, 3).map((o) => (
            <StoreLogo key={o.id} name={o.name} logoUrl={o.logoUrl} color={o.color} size={26} />
          ))}
        </span>
        <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-ink sm:text-[14px]">{moreCardsText(offers.length, city)}</span>
        <ChevronRight className="size-4 shrink-0 text-fg-2" aria-hidden />
      </button>
      <OffersSheet offers={offers} title={`Mais cartões em ${city}`} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const FIRST = 3;

/** Quem ainda não tem cartão: as primeiras lojas à vista e todas num toque */
export function CardOffers({ offers, city }: { offers: CardOffer[]; city: string }) {
  const [open, setOpen] = useState(false);
  // uma a mais não vale um botão
  const short = offers.length > FIRST + 1;
  return (
    <>
      <OfferRows offers={short ? offers.slice(0, FIRST) : offers} />
      {short && (
        <>
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={buttonClass("secondary", "md", "mt-3 w-full rounded-full!")}>
            Ver as {offers.length} lojas
          </button>
          <OffersSheet offers={offers} title={`Cartões fidelidade em ${city}`} open={open} onClose={() => setOpen(false)} />
        </>
      )}
    </>
  );
}
