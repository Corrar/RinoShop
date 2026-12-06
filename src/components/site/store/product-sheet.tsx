"use client";

import { useId, useState } from "react";
import { Moon, ShoppingBag } from "lucide-react";
import { NOTE_MAX, unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { Sheet, SheetClose } from "./sheet";
import { PriceTag, ProductArt, QtyStepper } from "./product-bits";
import type { MenuProduct } from "./types";

/** Sheet do produto: arte grande, descrição, observação, quantidade e "Adicionar · R$" */
export function ProductSheet() {
  const { productId, productsById, closeProduct } = useStorePage();
  // mantém o último produto visível enquanto o sheet anima a saída
  const [shownId, setShownId] = useState(productId);
  if (productId && productId !== shownId) setShownId(productId);
  const product = shownId ? productsById.get(shownId) : undefined;
  const titleId = useId();

  return (
    <Sheet open={Boolean(productId && product)} onClose={closeProduct} labelledBy={titleId} size="lg">
      {product && <ProductBody key={product.id} product={product} titleId={titleId} />}
    </Sheet>
  );
}

function ProductBody({ product: p, titleId }: { product: MenuProduct; titleId: string }) {
  const { store, enabled, add, closeProduct, openInfo, qtyByProduct } = useStorePage();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const noteId = useId();
  const total = unitPrice(p) * qty;
  const inCart = qtyByProduct.get(p.id) ?? 0;

  function submit() {
    if (add(p.id, qty, note)) closeProduct();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* arte */}
      <div className="relative shrink-0">
        <ProductArt
          name={p.name}
          imageUrl={p.imageUrl}
          emoji={p.emoji}
          color={store.brandColor}
          className="h-[clamp(200px,36dvh,320px)] w-full sm:h-full sm:min-h-[440px]"
          emojiScale={0.56}
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card/80 to-transparent sm:hidden" />
        <SheetClose onClick={closeProduct} tone="glass" className="absolute right-3 top-3 z-30 sm:hidden" />
      </div>

      {/* conteúdo */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3 sm:px-7 sm:pt-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="eyebrow !text-[10.5px] !text-fg-3">{p.section || "Cardápio"}</div>
              <h2 id={titleId} className="mt-1.5 font-display text-[26px] font-bold leading-[1.02] tracking-[-0.045em] sm:text-[30px]">
                {p.name}
              </h2>
            </div>
            <SheetClose onClick={closeProduct} className="hidden sm:grid" />
          </div>
          {p.description && <p className="mt-2.5 text-[14.5px] leading-relaxed text-fg-2">{p.description}</p>}
          <PriceTag price={p.price} promoPrice={p.promoPrice} size="lg" className="mt-4" />
          {inCart > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-[12px] font-medium text-fg-2">
              <ShoppingBag className="size-3.5 text-coral" /> Você já tem {inCart} na sacola
            </p>
          )}

          {enabled && p.available && (
            <div className="mt-6 border-t-[.5px] border-line pt-5">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={noteId} className="text-[14px] font-semibold">
                  Alguma observação?
                </label>
                <span className="font-mono text-[11px] text-fg-3 tabular-nums">
                  {note.length}/{NOTE_MAX}
                </span>
              </div>
              <textarea
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
                maxLength={NOTE_MAX}
                rows={2}
                placeholder="Ex.: sem cebola, maionese à parte…"
                className="mt-2 w-full resize-none rounded-[16px] border-[.5px] border-line bg-sunken px-3.5 py-3 text-[14.5px] leading-relaxed text-fg outline-none transition-colors placeholder:text-fg-3 focus:border-line-2 focus:bg-raised"
              />
            </div>
          )}

          {enabled && !store.open && p.available && (
            <p className="mt-4 flex items-start gap-2 rounded-2xl bg-sunken p-3 text-[12.5px] leading-snug text-fg-2">
              <Moon className="mt-px size-4 shrink-0 text-lavender" />
              Loja fechada agora — você pode montar a sacola e enviar; o pedido será respondido quando abrir.
            </p>
          )}
        </div>

        {/* rodapé */}
        <div className="shrink-0 border-t-[.5px] border-line bg-card/95 px-4 py-3 backdrop-blur sm:px-6 sm:py-4">
          {!p.available ? (
            <button
              type="button"
              disabled
              className="h-12 w-full rounded-full bg-sunken text-[15px] font-semibold text-fg-3"
            >
              Indisponível no momento
            </button>
          ) : enabled ? (
            <div className="flex items-center gap-3">
              <QtyStepper value={qty} onChange={(v) => setQty(Math.max(1, Math.min(99, v)))} />
              <button
                type="button"
                data-autofocus
                onClick={submit}
                className={cn(
                  "flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-full bg-coral pl-5 pr-4 text-[15px] font-semibold text-white",
                  "shadow-[inset_0_1px_0_rgb(255_255_255/.3),0_14px_28px_-14px_rgb(238_86_65/.9)] transition-[transform,filter] duration-200 ease-spring hover:brightness-110 active:scale-[.98]",
                )}
              >
                <span>Adicionar</span>
                <span className="tabular-nums">{money(total)}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] leading-snug text-fg-3">Esta loja ainda não recebe pedidos pelo app.</p>
              <button
                type="button"
                onClick={() => {
                  closeProduct();
                  openInfo();
                }}
                className="h-11 shrink-0 rounded-full bg-fg px-5 text-[14px] font-semibold text-ink shadow-key"
              >
                Ver contatos
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
