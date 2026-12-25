"use client";

import { useId, type ReactNode } from "react";
import { Check, Info, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { StorePageProvider, useStorePage, type ReorderInput } from "@/components/site/cart/cart-context";
import { CartBar, CartBarSpacer } from "@/components/site/cart/cart-bar";
import { CartSheet } from "@/components/site/cart/cart-sheet";
import { QuoteSheet } from "@/components/site/quote/quote-sheet";
import { InfoSheet } from "./info-sheet";
import { ProductSheet } from "./product-sheet";
import { Sheet } from "./sheet";
import type { MenuProduct, StoreBasics, StoreCoupon, StoreInfoData } from "./types";

/* Animações locais da página da loja (o globals.css é compartilhado) */
const CSS = `
@keyframes rs-pop { 0% { transform: scale(.4) } 60% { transform: scale(1.2) } 100% { transform: scale(1) } }
@keyframes rs-flash {
  0% { box-shadow: 0 0 0 0 rgb(200 55 31 / 0); background-color: rgb(200 55 31 / 0) }
  12%, 65% { box-shadow: 0 0 0 2px rgb(200 55 31 / .55), 0 0 0 6px rgb(200 55 31 / .08); background-color: rgb(200 55 31 / .04) }
  100% { box-shadow: 0 0 0 0 rgb(200 55 31 / 0); background-color: rgb(200 55 31 / 0) }
}
@keyframes rs-toast { from { opacity: 0; transform: translateY(10px) scale(.96) } to { opacity: 1; transform: none } }
[data-flash="true"] { animation: rs-flash 2.4s cubic-bezier(.32,.72,0,1) both; }
@media (prefers-reduced-motion: reduce) { [data-flash="true"] { animation-duration: .01s; } }
`;

/** Envolve a página da loja: estado da sacola + sheets + barra flutuante */
export function StoreShell({
  store,
  products,
  coupons,
  info,
  tags,
  reorder,
  children,
}: {
  store: StoreBasics;
  products: MenuProduct[];
  coupons: StoreCoupon[];
  info: StoreInfoData;
  tags: string[];
  reorder?: ReorderInput | null;
  children: ReactNode;
}) {
  return (
    <StorePageProvider store={store} products={products} coupons={coupons} reorder={reorder}>
      <style href="rs-store-page" precedence="default">
        {CSS}
      </style>
      {children}
      <CartBarSpacer />
      <CartBar />
      <ProductSheet />
      <CartSheet />
      <InfoSheet info={info} tags={tags} />
      <QuoteSheet />
      <ConflictDialog />
      <Toasts />
    </StorePageProvider>
  );
}

function ConflictDialog() {
  const { conflict, resolveConflict, store } = useStorePage();
  const titleId = useId();
  return (
    <Sheet open={Boolean(conflict)} onClose={() => resolveConflict(false)} labelledBy={titleId} size="sm" showHandle={false}>
      <div className="px-6 pb-6 pt-7 text-center">
        <span className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-coral-soft text-coral">
          <ShoppingBag className="size-6" />
        </span>
        <h2 id={titleId} className="text-[20px] font-semibold text-ink">
          Começar uma nova sacola?
        </h2>
        <p className="mx-auto mt-2 max-w-[320px] text-[14px] leading-relaxed text-fg-2">
          Sua sacola tem itens de <b className="font-semibold text-ink">{conflict?.otherName}</b>. Para{" "}
          {conflict?.reorder ? "repetir o pedido" : "pedir"} na {store.name}, a sacola anterior será limpa.
        </p>
        <div className="mt-6 grid gap-2">
          <button
            type="button"
            data-autofocus
            onClick={() => resolveConflict(true)}
            className="h-12 rounded-full bg-coral text-[15px] font-semibold text-white transition-colors hover:brightness-95"
          >
            Limpar e adicionar
          </button>
          <button
            type="button"
            onClick={() => resolveConflict(false)}
            className="h-12 rounded-[8px] text-[15px] font-semibold text-coral hover:bg-coral-soft"
          >
            Manter sacola atual
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function Toasts() {
  const { toasts } = useStorePage();
  return (
    <div
      aria-live="polite"
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-[65] flex flex-col items-center gap-2 px-4 xl:bottom-8"
    >
      {toasts.map((t) =>
        t.quiet ? (
          <span key={t.id} className="sr-only">
            {t.text}
          </span>
        ) : (
        <div
          key={t.id}
          className={cn(
            "inline-flex max-w-full items-center gap-2 rounded-[8px] bg-ink py-2.5 pl-2.5 pr-4 text-[14px] font-medium text-on-ink shadow-pop",
            "animate-[rs-toast_.35s_var(--ease-spring)_both]",
          )}
        >
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full",
              t.tone === "ok" ? "bg-mint text-white" : "bg-white/15 text-white",
            )}
          >
            {t.tone === "ok" ? <Check className="size-3.5" strokeWidth={3} /> : <Info className="size-3.5" />}
          </span>
          <span className="truncate">{t.text}</span>
        </div>
        ),
      )}
    </div>
  );
}
