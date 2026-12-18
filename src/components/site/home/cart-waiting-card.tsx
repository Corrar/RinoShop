"use client";

import Link from "next/link";
import { ShoppingBag, X } from "lucide-react";
import { itemsText, waitingCart } from "@/lib/cart-reminder-rules";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { useActiveCart } from "@/components/site/cart/active-cart";
import { cn } from "@/lib/utils";

/** assinatura da sacola cujo cartão foi escondido: volta quando a sacola muda */
const hiddenStore = createLocalStore<string | null>("rinoshop:cart-card-hidden", null, (v) =>
  typeof v === "string" && v.length < 80 ? v : null,
);

/** "Sua sacola está esperando" + a loja e quantos itens: a sacola ativa deste aparelho, com atalho para a loja */
export function CartWaitingCard({ className }: { className?: string }) {
  const cart = useActiveCart();
  const hidden = useLocalStore(hiddenStore);
  const w = waitingCart(cart, hidden);
  if (!w) return null;
  return (
    <section className={cn("mx-auto max-w-xl", className)} aria-label="Sacola esperando">
      <div className="flex items-center gap-3 rounded-[26px] bg-card p-4 shadow-float sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-white" aria-hidden>
          <ShoppingBag className="size-5" strokeWidth={2.2} />
        </span>
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="text-[12.5px] text-fg-3">Sua sacola está esperando</span>
          <b className="mt-0.5 truncate text-[15px] font-semibold text-ink">{w.storeName}</b>
          <span className="mt-0.5 text-[12.5px] text-fg-3">{itemsText(w.items)}</span>
        </span>
        <Link
          href={`/loja/${w.storeSlug}`}
          className="inline-flex h-9 shrink-0 items-center rounded-full bg-ink px-3.5 text-[13px] font-semibold text-white transition-transform active:scale-95"
        >
          Continuar
        </Link>
        <button
          type="button"
          onClick={() => hiddenStore.set(w.sig)}
          aria-label="Esconder lembrete da sacola"
          className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-sunken"
        >
          <X className="size-4" />
        </button>
      </div>
    </section>
  );
}
