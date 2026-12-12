"use client";

import { useId, useState } from "react";
import { Moon, Share2, ShoppingBag } from "lucide-react";
import { NOTE_MAX, unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { shareLink } from "@/components/site/share";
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
  const { store, enabled, add, closeProduct, openInfo, qtyByProduct, toast } = useStorePage();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const noteId = useId();
  const total = unitPrice(p) * qty;
  const inCart = qtyByProduct.get(p.id) ?? 0;

  async function share() {
    const price = money(p.promoPrice != null && p.promoPrice < p.price ? p.promoPrice : p.price);
    const r = await shareLink({
      storeId: store.id,
      productId: p.id,
      title: `${p.name} — ${store.name}`,
      text: `${p.name} por ${price} na ${store.name}, no PedeRino`,
      path: `/loja/${store.slug}?produto=${p.id}`,
    });
    if (r === "copied") toast("Link do produto copiado", "info");
    else if (r === "failed") toast("Não deu para compartilhar agora.", "info");
  }

  function submit() {
    if (add(p.id, qty, note)) closeProduct();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* arte */}
      {/* no desktop a arte preenche a coluna por posição absoluta: com altura
          "100%" o contêiner de tamanho ficava sem altura e o emoji sumia */}
      <div className="relative shrink-0 sm:min-h-[440px]">
        <ProductArt
          name={p.name}
          imageUrl={p.imageUrl}
          emoji={p.emoji}
          className="h-[clamp(200px,36dvh,320px)] w-full sm:absolute sm:inset-0 sm:h-auto"
          emojiScale={0.56}
        />
        <SheetClose onClick={closeProduct} tone="glass" className="absolute right-3 top-3 z-30 sm:hidden" />
      </div>

      {/* conteúdo */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3 sm:px-7 sm:pt-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] text-fg-2">{p.section || "Cardápio"}</div>
              <h2 id={titleId} className="mt-0.5 text-[20px] font-semibold leading-snug text-ink sm:text-[22px]">
                {p.name}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={share}
                aria-label={`Compartilhar ${p.name}`}
                title="Compartilhar"
                className="press grid size-10 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised"
              >
                <Share2 className="size-[18px]" strokeWidth={2} />
              </button>
              <SheetClose onClick={closeProduct} className="hidden sm:grid" />
            </div>
          </div>
          {p.description && <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{p.description}</p>}
          <PriceTag price={p.price} promoPrice={p.promoPrice} size="lg" className="mt-3" />
          {inCart > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-[4px] bg-coral-soft px-2 py-1 text-[12.5px] font-medium text-coral">
              <ShoppingBag className="size-3.5" /> Você já tem {inCart} na sacola
            </p>
          )}

          {enabled && p.available && (
            <div className="-mx-5 mt-6 sm:-mx-7">
              <div className="bg-sunken px-5 py-3 sm:px-7">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={noteId} className="text-[15px] font-semibold text-ink">
                  Alguma observação?
                </label>
                <span className="text-[12px] text-fg-2 tabular-nums">
                  {note.length}/{NOTE_MAX}
                </span>
              </div>
              </div>
              <textarea
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
                maxLength={NOTE_MAX}
                rows={2}
                placeholder="Ex.: sem cebola, maionese à parte…"
                className="mx-5 mt-3 block w-[calc(100%-2.5rem)] resize-none rounded-[18px] bg-card shadow-float px-3.5 py-3 text-[14px] leading-relaxed text-ink outline-none transition-colors placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink sm:mx-7 sm:w-[calc(100%-3.5rem)]"
              />
            </div>
          )}

          {enabled && !store.open && p.available && (
            <p className="mt-4 flex items-start gap-2 rounded-[14px] bg-sunken p-3 text-[13px] leading-snug text-fg-2">
              <Moon className="mt-px size-4 shrink-0 text-lavender" />
              Loja fechada agora — você pode montar a sacola e enviar; o pedido será respondido quando abrir.
            </p>
          )}
        </div>

        {/* rodapé */}
        <div className="shrink-0 border-t border-line bg-card px-4 py-3 sm:px-6 sm:py-4">
          {!p.available ? (
            <button
              type="button"
              disabled
              className="h-12 w-full rounded-[14px] bg-sunken text-[15px] font-semibold text-fg-3"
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
                  "flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-full bg-coral px-4 text-[15px] font-semibold text-white",
                  "transition-[transform,background-color] duration-200 hover:brightness-95 active:scale-[.98]",
                )}
              >
                <span>Adicionar</span>
                <span className="tabular-nums">{money(total)}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] leading-snug text-fg-2">Esta loja ainda não recebe pedidos pelo app.</p>
              <button
                type="button"
                onClick={() => {
                  closeProduct();
                  openInfo();
                }}
                className="h-11 shrink-0 rounded-full bg-coral px-5 text-[14px] font-semibold text-white hover:brightness-95"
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
