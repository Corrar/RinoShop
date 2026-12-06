"use client";

import { useState } from "react";
import { Gift, Pencil } from "lucide-react";
import { NOTE_MAX, type CartLine, type CartTotals, type FulfillmentMode } from "@/lib/cart";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ProductThumb } from "@/components/brand/illustration";
import { QtyStepper } from "@/components/site/store/product-bits";
import type { MenuProduct, StoreBasics } from "@/components/site/store/types";

/* Blocos compartilhados entre a sacola (sheet) e o painel lateral */

export function deliveryTime(s: Pick<StoreBasics, "deliveryTimeMin" | "deliveryTimeMax">) {
  if (s.deliveryTimeMin && s.deliveryTimeMax) return `${s.deliveryTimeMin}–${s.deliveryTimeMax} min`;
  if (s.deliveryTimeMin) return `${s.deliveryTimeMin} min`;
  return null;
}

export function deliveryFeeText(fee: number | null) {
  if (fee == null) return "Taxa a combinar";
  return fee === 0 ? "Entrega grátis" : money(fee);
}

export function TotalsList({
  totals,
  mode,
  className,
  compact = false,
}: {
  totals: CartTotals;
  mode: FulfillmentMode | null;
  className?: string;
  compact?: boolean;
}) {
  const row = "flex items-center justify-between gap-3";
  const c = totals.coupon;
  return (
    <dl className={cn("grid gap-1.5 text-[13.5px]", compact && "text-[13px]", className)}>
      <div className={row}>
        <dt className="text-fg-2">Subtotal</dt>
        <dd className="tabular-nums">{money(totals.subtotal)}</dd>
      </div>
      {c?.valid && totals.discount > 0 && (
        <div className={row}>
          <dt className="text-fg-2">
            Desconto <span className="font-mono text-[11.5px] text-mint">{c.code}</span>
          </dt>
          <dd className="tabular-nums text-mint">−{money(totals.discount)}</dd>
        </div>
      )}
      {mode === "DELIVERY" && (
        <div className={row}>
          <dt className="text-fg-2">Taxa de entrega</dt>
          <dd className="tabular-nums">
            {totals.deliveryFee == null ? (
              <span className="text-fg-3">a combinar</span>
            ) : totals.deliveryCharged === 0 ? (
              <span className="inline-flex items-baseline gap-1.5">
                {totals.deliveryDiscount > 0 && <s className="text-[12px] text-fg-3">{money(totals.deliveryFee)}</s>}
                <span className="font-semibold text-mint">Grátis</span>
              </span>
            ) : (
              money(totals.deliveryCharged)
            )}
          </dd>
        </div>
      )}
      {c?.valid && c.gift && (
        <div className={row}>
          <dt className="inline-flex items-center gap-1.5 text-fg-2">
            <Gift className="size-3.5 text-pink" /> Brinde
          </dt>
          <dd className="truncate text-right font-medium text-pink">{c.gift}</dd>
        </div>
      )}
      <div className={cn(row, "mt-1.5 border-t-[.5px] border-line pt-2.5")}>
        <dt className="font-semibold">Total</dt>
        <dd className={cn("font-display font-bold tabular-nums tracking-[-0.03em]", compact ? "text-[18px]" : "text-[21px]")}>
          {money(totals.total)}
          {mode === "DELIVERY" && totals.deliveryFee == null && (
            <span className="ml-1 font-sans text-[11px] font-medium text-fg-3">+ entrega</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** Linha da sacola: miniatura, nome, observação editável, quantidade e total */
export function CartLineRow({
  line,
  product,
  color,
  onQty,
  onNote,
  compact = false,
}: {
  line: CartLine;
  product?: MenuProduct;
  color: string;
  onQty: (qty: number) => void;
  onNote?: (note: string) => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(line.note);
  return (
    <li className={cn("flex gap-3", compact ? "py-2.5" : "py-3.5")}>
      {!compact && product && (
        <ProductThumb
          name={line.name}
          imageUrl={product.imageUrl}
          emoji={product.emoji}
          color={color}
          className="size-14"
          rounded="rounded-[14px]"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className={cn("font-semibold leading-snug", compact ? "text-[13.5px]" : "text-[14.5px]")}>{line.name}</p>
          <span className={cn("shrink-0 font-semibold tabular-nums", compact ? "text-[13px]" : "text-[14px]")}>
            {money(line.lineTotal)}
          </span>
        </div>
        {line.unitPrice < line.listPrice && !compact && (
          <p className="text-[12px] text-fg-3 tabular-nums">
            {line.qty} × <span className="text-mint">{money(line.unitPrice)}</span>
          </p>
        )}
        {editing && onNote ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onNote(draft);
              setEditing(false);
            }}
          >
            <input
              autoFocus
              value={draft}
              maxLength={NOTE_MAX}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ex.: sem cebola"
              aria-label={`Observação de ${line.name}`}
              className="h-9 min-w-0 flex-1 rounded-full border-[.5px] border-line-2 bg-sunken px-3.5 text-[13px] outline-none focus:bg-raised"
            />
            <button type="submit" className="h-9 shrink-0 rounded-full bg-fg px-3.5 text-[12.5px] font-semibold text-ink">
              Salvar
            </button>
          </form>
        ) : line.note ? (
          <p className="mt-0.5 line-clamp-2 text-[12.5px] italic leading-snug text-fg-3">“{line.note}”</p>
        ) : null}
        <div className={cn("flex items-center justify-between gap-2", compact ? "mt-1.5" : "mt-2")}>
          <QtyStepper value={line.qty} onChange={onQty} size="sm" removable label={`Quantidade de ${line.name}`} />
          {onNote && !editing && (
            <button
              type="button"
              onClick={() => {
                setDraft(line.note);
                setEditing(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg"
            >
              <Pencil className="size-3.5" />
              {line.note ? "Editar obs." : "Observação"}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
