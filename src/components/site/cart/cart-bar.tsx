"use client";

import { ChevronRight, ShoppingBag } from "lucide-react";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "./cart-context";

/** Barra flutuante "Ver sacola" (acima da tab bar no celular; some no desktop largo, onde há o painel) */
export function CartBar() {
  const { enabled, totals, openCart, bump, store, cartOpen } = useStorePage();
  if (!enabled || totals.count === 0) return null;
  const items = `${totals.count} ${totals.count === 1 ? "item" : "itens"}`;
  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom)+10px)] z-30 flex justify-center px-3 md:bottom-5 xl:hidden",
        "transition-[translate,opacity] duration-300 ease-soft starting:translate-y-8 starting:opacity-0",
        cartOpen && "translate-y-8 opacity-0",
      )}
    >
      <button
        type="button"
        onClick={openCart}
        aria-label={`Ver sacola: ${items}, total ${money(totals.total)}`}
        className={cn(
          "group pointer-events-auto flex h-[58px] w-full max-w-[540px] items-center gap-3 rounded-full bg-coral pl-2 pr-4 text-white",
          "shadow-[inset_0_1px_0_rgb(255_255_255/.3),0_18px_40px_-14px_rgb(238_86_65/.75),0_8px_24px_-10px_rgb(0_0_0/.8)]",
          "transition-[transform,filter] duration-200 ease-spring hover:brightness-110 active:scale-[.98]",
        )}
      >
        <span className="relative grid size-[42px] shrink-0 place-items-center rounded-full bg-black/15">
          <ShoppingBag className="size-5" />
          <i
            key={bump}
            className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 font-mono text-[11px] font-bold not-italic text-coral shadow animate-[rs-pop_.5s_var(--ease-spring)]"
          >
            {totals.count}
          </i>
        </span>
        <span className="grid min-w-0 flex-1 text-left leading-tight">
          <b className="text-[15px] font-semibold">Ver sacola</b>
          <span className="truncate text-[12px] text-white/80">
            {items}
            {!store.open && " · loja fechada"}
          </span>
        </span>
        <b className="text-[16px] font-semibold tabular-nums">{money(totals.total)}</b>
        <ChevronRight className="size-5 opacity-80 transition-transform duration-200 group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}

/** Espaço no fim da página para a barra não cobrir conteúdo */
export function CartBarSpacer() {
  const { enabled, totals } = useStorePage();
  if (!enabled || totals.count === 0) return null;
  return <div aria-hidden className="h-20 xl:hidden" />;
}
