"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Moon, Pause, ShoppingBag, X } from "lucide-react";
import { cartItemsText, continueCartHref, itemsText, previewRequest, reusablePreview, storeStatus, waitingCart } from "@/lib/cart-reminder-rules";
import type { CartPreview } from "@/lib/cart-preview";
import { totalText } from "@/lib/cart";
import { cartPreview } from "@/app/(site)/cart-reminder-actions";
import { StoreLogo } from "@/components/brand/store-visuals";
import { ItemArt } from "@/components/site/item-art";
import { useLocalStore } from "@/components/site/cart/local-store";
import { cartCardHiddenStore, useActiveCart } from "@/components/site/cart/active-cart";
import { cn } from "@/lib/utils";

/** undefined = carregando; null = loja fora do ar; "fail" = não deu para ver agora (fica o cartão simples) */
type Loaded = CartPreview | null | "fail" | undefined;

// a última prévia: voltar ao início na mesma visita mostra na hora (e só pede de novo depois de uns minutos)
let last: { key: string; value: CartPreview; at: number } | null = null;

function usePreview(key: string | null, req: ReturnType<typeof previewRequest>): Loaded {
  const [state, setState] = useState<{ key: string; value: Loaded } | null>(null);
  useEffect(() => {
    if (!key || !req || reusablePreview(last, key, Date.now()) !== undefined) return;
    let alive = true;
    cartPreview(req).then(
      (r) => {
        // loja fora do ar não fica guardada: se ela voltar, o cartão volta
        if (r.ok && r.preview) last = { key, value: r.preview, at: Date.now() };
        if (alive) setState({ key, value: r.ok ? r.preview : "fail" });
      },
      () => alive && setState({ key, value: "fail" }),
    );
    return () => {
      alive = false;
    };
    // req muda junto com key (key é o próprio req em texto)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!key) return undefined;
  if (state?.key === key && state.value !== undefined && state.value !== "fail") return state.value;
  // prévia guardada (mesmo um pouco velha) enquanto a nova chega: nada de esqueleto piscando
  if (last?.key === key) return last.value;
  return state?.key === key ? state.value : undefined;
}

export function CartWaitingCard({ className }: { className?: string }) {
  const cart = useActiveCart();
  const hidden = useLocalStore(cartCardHiddenStore);
  const w = waitingCart(cart, hidden);
  const req = w ? previewRequest(cart) : null;
  const key = req ? JSON.stringify(req) : null;
  const preview = usePreview(key, req);
  // a loja saiu do ar: o link daria em página vazia, então o cartão some
  if (!w || preview === null) return null;
  const p = preview && preview !== "fail" ? preview : null;
  const empty = p !== null && p.count === 0;
  const count = p ? p.count : w.items;
  const status = p ? storeStatus(p.store) : null;

  return (
    <section className={cn("mx-auto max-w-xl", className)} aria-label="Sacola esperando">
      <div className="rounded-[20px] bg-card p-3.5 shadow-float sm:rounded-[26px] sm:p-5">
        <div className="flex items-start gap-3">
          {p ? (
            <StoreLogo name={p.store.name} logoUrl={p.store.logoUrl} color={p.store.brandColor} size={44} className="max-sm:size-10! max-sm:text-[14.5px]!" />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink sm:size-11" aria-hidden>
              <ShoppingBag className="size-[18px] sm:size-5" strokeWidth={2.2} />
            </span>
          )}
          <span className="grid min-w-0 flex-1 leading-tight">
            <span className="text-[12px] text-fg-3 sm:text-[12.5px]">Sua sacola está esperando</span>
            <b className="mt-0.5 truncate text-[14px] font-semibold text-ink sm:text-[15px]">{p?.store.name ?? w.storeName}</b>
            {status ? (
              <span className={cn("mt-0.5 inline-flex h-[15px] items-center gap-1.5 text-[11.5px] font-medium sm:mt-1 sm:text-[12px]", status.tone === "open" ? "text-mint" : "text-fg-2")}>
                {status.tone === "open" ? (
                  <span className="size-1.5 rounded-full bg-current" aria-hidden />
                ) : status.tone === "paused" ? (
                  <Pause className="size-3" strokeWidth={2.4} aria-hidden />
                ) : (
                  <Moon className="size-3" strokeWidth={2.4} aria-hidden />
                )}
                {status.label}
              </span>
            ) : (
              preview === undefined && <span className="mt-0.5 block h-[15px] w-24 animate-pulse rounded-full bg-sunken sm:mt-1" aria-hidden />
            )}
          </span>
          <button
            type="button"
            onClick={() => cartCardHiddenStore.set(w.sig)}
            aria-label="Esconder lembrete da sacola"
            className="hit relative -mr-1.5 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-sunken"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-2.5 flex min-h-[56px] items-center gap-2.5 rounded-[14px] bg-sunken/55 p-2 pr-3 sm:mt-3.5 sm:min-h-[74px] sm:gap-3 sm:rounded-[18px] sm:p-2.5 sm:pr-3.5">
          {preview === undefined ? (
            <span className="flex flex-1 animate-pulse items-center gap-3" aria-hidden>
              <span className="size-10 rounded-[10px] bg-sunken sm:size-11 sm:rounded-[12px]" />
              <span className="grid flex-1 gap-1.5">
                <span className="h-3 w-3/5 rounded-full bg-sunken" />
                <span className="h-3 w-2/5 rounded-full bg-sunken" />
              </span>
            </span>
          ) : p && !empty ? (
            <>
              {p.discreet ? (
                // farmácia/saúde: nada de nome nem foto dos itens na tela do início
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-card text-ink sm:size-11 sm:rounded-[12px]" aria-hidden>
                  <ShoppingBag className="size-[18px] sm:size-5" strokeWidth={2.2} />
                </span>
              ) : (
                <Thumbs items={p.items} />
              )}
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="line-clamp-2 text-[13px] font-medium text-ink sm:text-[13.5px]">
                  {p.discreet ? "Itens guardados na sacola" : cartItemsText(p.items.map((i) => i.name))}
                </span>
                <span className="mt-0.5 text-[12px] tabular-nums text-fg-3 sm:text-[12.5px]">
                  {itemsText(count)} · {totalText({ total: p.subtotal, estimate: p.estimate })}
                </span>
              </span>
            </>
          ) : (
            <span className="text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">
              {empty ? "Os itens da sacola não estão disponíveis agora." : `${itemsText(count)} na sacola`}
            </span>
          )}
        </div>

        <Link
          href={empty ? `/loja/${w.storeSlug}` : continueCartHref(w.storeSlug)}
          className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14.5px] font-semibold text-on-ink transition-transform hover:bg-ink/90 active:scale-[.99] sm:mt-3"
        >
          {empty ? "Ver a loja" : "Continuar pedido"}
          <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />
        </Link>
      </div>
    </section>
  );
}

/** Até 3 fotos sobrepostas; com mais itens, a última vira "+N" */
function Thumbs({ items }: { items: CartPreview["items"] }) {
  const shown = items.length > 3 ? items.slice(0, 2) : items;
  const extra = items.length - shown.length;
  return (
    <span className="flex shrink-0" aria-hidden>
      {shown.map((i, n) => (
        <ItemArt
          key={`${i.productId}-${n}`}
          name={i.name}
          imageUrl={i.imageUrl}
          emoji={i.emoji}
          rounded="rounded-[12px]"
          className={cn("size-10 bg-card ring-2 ring-[color-mix(in_srgb,var(--color-sunken)_55%,var(--color-card))] sm:size-11", n > 0 && "-ml-3")}
        />
      ))}
      {extra > 0 && (
        <span className="-ml-3 grid size-10 place-items-center rounded-[12px] bg-ink text-[12.5px] font-semibold text-on-ink ring-2 ring-[color-mix(in_srgb,var(--color-sunken)_55%,var(--color-card))] sm:size-11 sm:text-[13px]">
          +{extra}
        </span>
      )}
    </span>
  );
}
