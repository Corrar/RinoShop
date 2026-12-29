"use client";

import { useRef } from "react";
import { ShoppingBag } from "lucide-react";
import { estimateText } from "@/lib/price-type";
import { quoteOnly } from "@/lib/cart";
import { closedByHours } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { GiftBar } from "@/components/site/store/deal-card";
import { useStorePage } from "./cart-context";
import { useLandBounce, useLandedValue, useRolled } from "./use-cart-land";

/**
 * Barra "Ver sacola" estilo iFood: faixa vermelha no rodapé (a tab bar some na
 * página da loja). No desktop largo some — lá existe o painel lateral.
 */
export function CartBar() {
  const { enabled, totals, openCart, store, cartOpen, lines } = useStorePage();
  const bar = useRef<HTMLButtonElement>(null);
  const bag = useRef<HTMLSpanElement>(null);
  // estilo iFood: número e total mudam quando o item "cai" na sacola
  const count = useLandedValue(totals.count);
  const total = useRolled(useLandedValue(totals.total));
  useLandBounce(bar, bag);
  if (!enabled || totals.count === 0) return null;
  const items = `${totals.count} ${totals.count === 1 ? "item" : "itens"}`;
  return (
    <div
      data-bag-bar
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg px-3 pt-2.5 md:border-0 md:bg-transparent md:px-4 md:pb-5 xl:hidden",
        "pb-[calc(env(safe-area-inset-bottom)+10px)]",
        // primeiro item: a barra sobe com mola
        "transition-[translate,opacity] duration-500 ease-spring starting:translate-y-full starting:opacity-0",
        cartOpen && "translate-y-8 opacity-0",
      )}
    >
      <GiftBar />
      <button
        ref={bar}
        type="button"
        onClick={openCart}
        aria-label={`${quoteOnly(lines) ? "Ver pedido de orçamento" : "Ver sacola"}: ${items}, total ${estimateText(totals.total, totals.estimate)}`}
        className="mx-auto flex h-12 sm:h-[52px] w-full max-w-[560px] items-center gap-3 rounded-full theme-ink bg-ink px-4 text-on-ink transition-[transform,background-color] duration-200 hover:bg-ink/90 active:scale-[.99] md:shadow-pop"
      >
        <span ref={bag} data-cart-target className="relative grid size-7 shrink-0 place-items-center">
          <ShoppingBag className="size-[22px]" strokeWidth={2} />
          <i
            key={count}
            className="absolute -right-1.5 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-white px-1 text-[11px] font-bold not-italic tabular-nums text-ink animate-[rs-pop_.5s_var(--ease-spring)]"
          >
            {Math.max(1, count)}
          </i>
        </span>
        <span className="min-w-0 flex-1 text-center text-[14.5px] sm:text-[15px] font-semibold">
          {quoteOnly(lines) ? "Ver orçamento" : "Ver sacola"}
          {closedByHours(store) && <span className="font-normal text-white/80"> · loja fechada</span>}
        </span>
        <b className="min-w-[84px] shrink-0 whitespace-nowrap text-right text-[14.5px] sm:text-[15px] font-semibold tabular-nums">{estimateText(total, totals.estimate, true)}</b>
      </button>
    </div>
  );
}

/** Espaço no fim da página para a barra não cobrir conteúdo */
export function CartBarSpacer() {
  const { enabled, totals } = useStorePage();
  if (!enabled || totals.count === 0) return null;
  // com a linha da promoção em cima, a barra é mais alta
  return <div aria-hidden className="h-20 xl:hidden [body:has([data-bag-gift])_&]:h-[136px]" />;
}
