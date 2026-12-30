"use client";

import { memo } from "react";
import type { Deal, DealNames } from "@/lib/deal";
import { sizesText } from "@/lib/fashion-view";
import { daysText } from "@/lib/made-to-order";
import { shownPrice, type ShownPrice } from "@/lib/price-type";
import { cn } from "@/lib/utils";
import { PieceArt } from "@/components/site/piece-art";
import { courseMonthly } from "../course-text";
import { dealRole } from "../deal-view";
import { QtyBadge } from "../menu-parts";
import { DealTag, PriceTag } from "../product-bits";
import type { MenuProduct } from "../types";

/** O que a promoção do dia muda no cartão */
export type CardDeal = { special: ShownPrice | null; deal: Deal | null; names: DealNames; ready: boolean };

/**
 * A peça na vitrine: foto em pé e, embaixo, o nome, o preço e os tamanhos que têm. O cartão todo abre a ficha.
 * `memo`: com 300 peças, mexer na sacola só redesenha a que mudou.
 */
export const FashionCard = memo(function FashionCard({
  p,
  offer,
  qty = 0,
  onOpen,
  sizes,
  price,
  oneLine = false,
  className = "w-full",
}: {
  p: MenuProduct;
  offer?: CardDeal | null;
  /** quantas já estão na sacola */
  qty?: number;
  onOpen: (id: string) => void;
  /** largura da foto na tela */
  sizes: string;
  /** prévia do cadastro: o preço digitado (null = ainda sem preço) */
  price?: ShownPrice | null;
  /** no trilho o nome fica numa linha; na grade, em até duas */
  oneLine?: boolean;
  /** largura do cartão (padrão: a do lugar dele) */
  className?: string;
}) {
  const has = sizesText(p);
  // sob encomenda: o prazo importa mais que o tamanho
  const small = p.leadTimeDays != null ? `Encomenda · até ${daysText(p.leadTimeDays)}` : has;
  return (
    <button type="button" onClick={() => onOpen(p.id)} className={cn("press group flex flex-col rounded-[16px] text-left", className)}>
      <span className="relative block w-full">
        <span aria-hidden>
          <PieceArt name={p.name} imageUrl={p.imageUrl} emoji={p.emoji} sizes={sizes} rounded="rounded-[16px]" className="zoom-media aspect-[3/4] w-full" />
        </span>
        {offer?.deal && (
          <DealTag deal={offer.deal} priced={offer.special !== null} kind="fashion" role={dealRole(p, offer.deal)} names={offer.names} ready={offer.ready} className="absolute bottom-2 left-2 max-w-[calc(100%-16px)]" />
        )}
        {qty > 0 && <QtyBadge qty={qty} className="absolute right-2 top-2" />}
      </span>
      <span className={cn("mt-2 w-full text-[14px] leading-5 text-ink sm:text-[15px]", oneLine ? "block truncate" : "line-clamp-2 [overflow-wrap:anywhere]")}>{p.name}</span>
      {p.course ? <b className="text-[14px] font-semibold leading-5 tabular-nums text-ink sm:text-[15px]">{courseMonthly(p.price)}</b> : price !== null && <PriceTag {...(price ?? offer?.special ?? shownPrice(p))} badge={false} className="leading-5" />}
      {small && (
        <span className="mt-0.5 block w-full truncate text-[12px] leading-4 text-fg-2 sm:text-[12.5px]">
          {small === has && has.includes("·") && <span className="sr-only">Tamanhos: </span>}
          {small}
        </span>
      )}
    </button>
  );
});
