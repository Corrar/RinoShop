"use client";

import type { ReactNode } from "react";
import { Moon, ShoppingBag } from "lucide-react";
import { money } from "@/lib/format";
import { useStorePage } from "./cart-context";
import { CartLineRow, TotalsList } from "./cart-ui";

/** Painel "Sua sacola" fixo à direita (desktop largo) */
export function CartPanel({ fallback }: { fallback?: ReactNode }) {
  const { enabled, lines, totals, mode, store, setQty, openCart, productsById } = useStorePage();
  if (!enabled) return <>{fallback}</>;
  return (
    <div className="sticky top-[calc(var(--rs-header,64px)+16px)] flex max-h-[calc(100dvh-var(--rs-header,64px)-32px)] flex-col overflow-hidden rounded-[26px] border-[.5px] border-line-2 bg-card shadow-mat">
      <div className="flex items-center justify-between gap-3 border-b-[.5px] border-line px-5 pb-3.5 pt-4">
        <div className="min-w-0">
          <div className="eyebrow !text-[10.5px] !text-fg-3">Seu pedido em</div>
          <h2 className="truncate font-display text-[19px] font-bold tracking-[-0.035em]">{store.name}</h2>
        </div>
        <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-sunken px-2.5 text-[12px] font-semibold">
          <ShoppingBag className="size-3.5 text-coral" />
          {totals.count}
        </span>
      </div>

      {lines.length === 0 ? (
        <div className="grid justify-items-center gap-1.5 px-6 py-10 text-center">
          <span className="mb-2 grid size-16 place-items-center rounded-[22px] bg-sunken">
            <ShoppingBag className="size-7 text-fg-3" strokeWidth={1.6} />
          </span>
          <p className="font-display text-[17px] font-bold tracking-[-0.03em]">Sua sacola está vazia</p>
          <p className="max-w-[230px] text-[13px] text-fg-3">Toque num item do cardápio para adicionar. O pedido vai direto pro WhatsApp da loja.</p>
        </div>
      ) : (
        <>
          <ul className="no-scrollbar min-h-0 flex-1 divide-y-[.5px] divide-line overflow-y-auto px-5">
            {lines.map((l) => (
              <CartLineRow
                key={l.key}
                line={l}
                product={productsById.get(l.productId)}
                color={store.brandColor}
                onQty={(q) => setQty(l.key, q)}
                compact
              />
            ))}
          </ul>
          <div className="border-t-[.5px] border-line px-5 pb-5 pt-4">
            {!store.open && (
              <p className="mb-3 flex items-start gap-2 text-[12px] leading-snug text-fg-2">
                <Moon className="mt-px size-3.5 shrink-0 text-lavender" />
                Loja fechada agora — o pedido será respondido quando abrir.
              </p>
            )}
            <TotalsList totals={totals} mode={mode} compact />
            <button
              type="button"
              onClick={openCart}
              className="mt-4 flex h-12 w-full items-center justify-between rounded-full bg-coral pl-5 pr-4 text-[14.5px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3),0_14px_28px_-14px_rgb(238_86_65/.9)] transition-[transform,filter] duration-200 ease-spring hover:brightness-110 active:scale-[.98]"
            >
              <span>Finalizar pedido</span>
              <span className="tabular-nums">{money(totals.total)}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
