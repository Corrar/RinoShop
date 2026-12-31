"use client";

import { useRef } from "react";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { Emoji } from "@/components/brand/emoji";
import { unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { UNIT } from "@/lib/measure";
import { cleanPriceType, promoOf, referenceText, shownPrice, type ShownPrice } from "@/lib/price-type";
import { cn } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";
import { isCourseItem } from "./course-text";
import { ItemFacts, ItemGone, TopBadge, goneLabel, itemDetail, type ItemProps } from "./menu-facts";
import { QtyBadge } from "./menu-parts";
import { Dots, StripArrows, useStrip } from "./photo-strip";
import type { MenuProduct } from "./types";

/* Serviço que tem o que mostrar: as fotos dele em cima e, embaixo, o serviço e os detalhes */

/** Produto que a loja de serviço também vende (um creme, um óculos) segue na linha do cardápio */
export function isServiceCard(p: MenuProduct, kind: StoreKind): boolean {
  if (kind !== "service" || !p.imageUrl || isCourseItem(p)) return false;
  return p.durationMin != null || !!p.photos?.length || cleanPriceType(p.priceType) !== "FIXED";
}

const stay = () => null;

/** Sem o "+": serviço sempre passa pela ficha (dia, horário e perguntas), e tocar no cartão já abre */
export function ServiceCard({ p, deal, names, ready, special, kind, qty, onOpen }: ItemProps) {
  const detail = itemDetail(p);
  return (
    <li id={`p-${p.id}`} data-service-card style={{ scrollMarginTop: "var(--rs-sticky, 140px)" }} className="group rounded-[28px] max-md:pb-6 max-md:pt-0.5 max-md:last:pb-2 md:bg-card md:p-3 md:shadow-float">
      <div className="relative">
        <Photos p={p} onOpen={onOpen} />
        {qty > 0 && <QtyBadge qty={qty} className="pointer-events-none absolute left-3 top-3" />}
      </div>
      <button type="button" onClick={onOpen} aria-label={goneLabel(p)} className="mt-2.5 block min-h-11 w-full rounded-[14px] px-1 text-left active:opacity-70 md:pb-1.5">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0 flex-1">
            {p.topRank != null && p.available && <TopBadge rank={p.topRank} className="mb-1.5" />}
            <h4 className={cn("line-clamp-2 text-[16px] font-semibold leading-[1.25] tracking-[-0.02em] [overflow-wrap:anywhere]", p.available ? "text-ink" : "text-fg-2")}>{p.name}</h4>
            <span className="mt-0.5 flex flex-col items-start">
              <ItemFacts p={p} deal={deal} special={special} kind={kind} names={names} ready={ready} />
            </span>
          </span>
          {p.available ? (
            <PricePill price={special ?? shownPrice(p)} />
          ) : (
            <span className="mt-1 shrink-0">
              <ItemGone p={p} />
            </span>
          )}
        </span>
        {detail && <span className="mt-1.5 line-clamp-2 text-pretty text-[13.5px] leading-[1.4] text-fg-2">{detail}</span>}
      </button>
    </li>
  );
}

/** As fotos passam com o dedo; no computador, com as setas. Tocar abre a ficha, onde elas aparecem inteiras */
function Photos({ p, onOpen }: { p: MenuProduct; onOpen: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const urls = [p.imageUrl!, ...(p.photos ?? []).map((x) => x.url)];
  const { ref, at, count, go, onScroll } = useStrip(urls.length, box, null, stay);
  const many = urls.length > 1;
  const art = (
    <span aria-hidden className="absolute inset-0 grid place-items-center text-[84px] leading-none">
      <Emoji char={p.emoji} />
    </span>
  );
  return (
    <div ref={box} className="relative aspect-[8/5] overflow-hidden rounded-[24px] bg-sunken md:rounded-[20px]">
      {/* quem usa teclado ou leitor de tela abre pelo botão com o nome, logo abaixo */}
      <div
        ref={ref}
        tabIndex={-1}
        onScroll={onScroll}
        onClick={onOpen}
        className={cn("no-scrollbar flex h-full cursor-pointer snap-x snap-mandatory overflow-y-hidden overscroll-x-contain outline-none", many ? "overflow-x-auto" : "overflow-x-hidden", !p.available && "opacity-55 grayscale")}
      >
        {urls.map((url) => (
          <span key={url} className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden">
            <UploadedImage src={url} alt="" sizes="(min-width: 768px) 460px, 100vw" className="object-cover" fallback={art} />
          </span>
        ))}
      </div>
      {many && (
        <>
          {/* no computador as setas aparecem com o mouse por cima ou o Tab: a foto fica limpa */}
          <div className="transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:opacity-0">
            <StripArrows at={at} go={go} />
          </div>
          <span className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <Dots at={at} count={count} />
          </span>
          <span className="sr-only">{urls.length} fotos</span>
        </>
      )}
    </div>
  );
}

/** O preço numa pílula, como nas fotos grandes do Início. Preço que varia mostra o menor, com "desde" */
function PricePill({ price }: { price: ShownPrice }) {
  const now = unitPrice(price);
  const quote = price.priceType === "QUOTE";
  const free = !quote && now === 0;
  const promo = quote || free ? null : promoOf(price);
  const under = quote ? referenceText(price) : free ? null : price.unit ? UNIT[price.unit].price : price.pack;
  return (
    <span className="flex max-w-[56%] shrink-0 flex-col items-end">
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap rounded-full bg-sunken px-3 py-1.5 text-[14.5px] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">
        {!quote && !free && (price.priceType === "FROM" || (price.max ?? 0) > now) && <small className="text-[12px] font-normal tracking-normal text-fg-2">desde </small>}
        {promo && (
          <>
            <span className="sr-only">de </span>
            <s className="text-[12px] font-normal tracking-normal text-fg-2">{promo.was}</s>
            <span className="sr-only"> por </span>
          </>
        )}
        <b className={cn("font-semibold", (promo || free) && "text-mint")}>{quote ? "Sob orçamento" : free ? "Grátis" : money(now)}</b>
      </span>
      {under && <small className="mt-1 text-right text-[12px] leading-[1.2] text-fg-2">{under}</small>}
    </span>
  );
}
