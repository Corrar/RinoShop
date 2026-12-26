"use client";

import type { ReactNode } from "react";
import { Clock } from "lucide-react";
import { TagPill } from "@/app/(site)/perfil/parts";
import { ItemArt } from "@/components/site/item-art";
import { money } from "@/lib/format";
import { priceUnit } from "@/lib/list-price";
import { daysText, leadBadge } from "@/lib/made-to-order";
import { oneLine } from "@/lib/multiline";
import { referenceText, type ShownPrice } from "@/lib/price-type";

/** A linha embaixo do nome: "3 sabores · até 3 dias", "Sob encomenda · até 7 dias" ou a descrição */
export function previewLine({ flavors, many, lead, description }: { flavors: number; many: string; lead: number | null; description: string }): string {
  if (flavors > 1) return [`${flavors} ${many}`, lead ? `até ${daysText(lead)}` : ""].filter(Boolean).join(" · ");
  return lead ? leadBadge(lead) : oneLine(description);
}

const Soft = ({ children }: { children: ReactNode }) => <span className="text-[12.5px] text-fg-2">{children}</span>;
const Strong = ({ children }: { children: ReactNode }) => <b className="font-semibold tabular-nums text-ink">{children}</b>;

function PreviewPrice({ price }: { price: ShownPrice | null }) {
  if (!price) return <Soft>O preço aparece aqui</Soft>;
  if (price.priceType === "QUOTE") {
    const from = referenceText(price);
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-8 items-center rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-on-ink">Pedir orçamento</span>
        {from && <Soft>{from}</Soft>}
      </span>
    );
  }
  const promo = price.promoPrice != null && price.promoPrice < price.price;
  const now = promo ? price.promoPrice! : price.price;
  const per = priceUnit(price);
  const from = price.priceType === "FROM";
  return (
    <>
      {from && <Soft>a partir de </Soft>}
      <Strong>{now === 0 && !from ? "Grátis" : money(now)}</Strong>
      {!from && price.max != null && price.max > now && (
        <>
          <Soft> a </Soft>
          <Strong>{money(price.max)}</Strong>
        </>
      )}
      {per && <Soft> {per}</Soft>}
      {promo && (
        <>
          {" "}
          <s className="text-xs text-fg-3">{money(price.price)}</s> <span className="text-[12.5px] font-semibold text-mint-deep">-{Math.round((1 - now / price.price) * 100)}%</span>
        </>
      )}
    </>
  );
}

/** "Assim o cliente vê" */
export function Preview({ name, line, image, emoji, price, available, featured, duration, className }: { name: string; line: string; image: string; emoji: string; price: ShownPrice | null; available: boolean; featured: boolean; duration: string; className?: string }) {
  return (
    <section aria-label="Assim o cliente vê" className={`grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[24px] bg-sunken p-3.5 ${className ?? ""}`}>
      <p className="px-0.5 text-[12.5px] font-semibold text-fg-2">Assim o cliente vê</p>
      <div className="flex items-center gap-3 rounded-[18px] bg-card p-3">
        <div className="min-w-0 flex-1">
          {(featured || !available) && (
            <TagPill size="sm" className="mb-1.5" muted={!available}>
              {available ? "Destaque" : "Esgotado"}
            </TagPill>
          )}
          <p className={`line-clamp-2 text-[14.5px] font-semibold ${available ? "text-ink" : "text-fg-2"}`}>{name || "Nome do item"}</p>
          {line && <p className="mt-0.5 line-clamp-1 text-[12.5px] text-fg-2">{line}</p>}
          <div className="mt-1.5 text-[14px] text-ink">
            <PreviewPrice price={price} />
          </div>
          {duration && (
            <p className="mt-1 inline-flex items-center gap-1 text-[12.5px] text-fg-2">
              <Clock className="size-3.5" /> {duration}
            </p>
          )}
        </div>
        <ItemArt name={name || "Item"} imageUrl={image || null} emoji={emoji} dim={!available} rounded="rounded-[14px]" className="size-[72px]" />
      </div>
    </section>
  );
}
