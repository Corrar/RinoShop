"use client";

import { canSchedule } from "@/lib/scheduled-order";
import { allMadeToOrder } from "@/lib/made-to-order";
import { bookableWhenClosed } from "@/lib/booking";
import { catalogWord } from "@/lib/verticals";
import { closedByHours, neverOpens } from "@/lib/hours";
import { notePlaceholder } from "@/lib/verticals";
import { useRef, type ReactNode } from "react";
import { Moon, ShoppingBag } from "lucide-react";
import { estimateText } from "@/lib/price-type";
import { quoteOnly } from "@/lib/cart";
import { cn } from "@/lib/utils";
import { TagPill } from "@/app/(site)/perfil/parts";
import { weighVerb } from "@/components/site/store/by-amount";
import { DealHint } from "@/components/site/store/deal-card";
import { giftMarks } from "@/components/site/store/deal-view";
import { useStorePage } from "./cart-context";
import { CartLineRow, lineMaxQty, TotalsList } from "./cart-ui";
import { useLandBounce, useLandedValue } from "./use-cart-land";

/** Painel "Sua sacola" fixo à direita (desktop largo) */
export function CartPanel({ fallback }: { fallback?: ReactNode }) {
  const { enabled, lines, totals, mode, store, setQty, setAmount, openEdit, openCart, productsById, feeHint, deals } = useStorePage();
  const pill = useRef<HTMLSpanElement>(null);
  const count = useLandedValue(totals.count);
  useLandBounce(pill, pill);
  if (!enabled) return <>{fallback}</>;
  const marks = giftMarks(deals, lines, totals);
  // fechada ou pausada: o botão não abre um checkout que não pode ser enviado
  // só encomenda: a loja aceita mesmo fechada (confirma quando abrir)
  // encomenda e horário marcado vão mesmo com a loja fechada
  const outOfHours =
    closedByHours(store) &&
    !quoteOnly(lines) &&
    (neverOpens(store.openingHours) || !allMadeToOrder(lines.map((l) => ({ leadDays: productsById.get(l.productId)?.leadTimeDays })))) &&
    !bookableWhenClosed(store.timeBooking, lines.map((l) => ({ durationMin: l.durationMin, qty: l.qty, options: l.chosen, measure: l.measure })));
  const paused = !store.acceptingOrders;
  // fechada, mas dá para escolher um horário em que ela abre
  const scheduling =
    outOfHours &&
    !paused &&
    canSchedule({ kind: store.kind, acceptsScheduled: Boolean(store.acceptsScheduled), hasMadeToOrder: lines.some((l) => productsById.get(l.productId)?.leadTimeDays) });
  const closed = outOfHours && !scheduling;
  const blocked = closed || paused;
  return (
    <div className="sticky top-[calc(var(--rs-header,72px)+16px)] flex max-h-[calc(100dvh-var(--rs-header,72px)-32px)] flex-col overflow-hidden rounded-[18px] bg-card shadow-float">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 pb-3.5 pt-4">
        <div className="min-w-0">
          <div className="text-[13px] text-fg-2">Seu pedido em</div>
          <h2 className="truncate text-[17px] font-semibold text-ink">{store.name}</h2>
        </div>
        <span ref={pill} data-cart-target className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-coral-soft px-2.5 text-[12.5px] font-semibold text-coral">
          <ShoppingBag className="size-3.5" />
          {count}
        </span>
      </div>

      {lines.length === 0 ? (
        <div className="grid justify-items-center gap-1.5 px-6 py-10 text-center">
          <span className="mb-2 grid size-16 place-items-center rounded-full bg-sunken">
            <ShoppingBag className="size-7 text-fg-3" strokeWidth={2} />
          </span>
          <p className="text-[16px] font-semibold text-ink">Sua sacola está vazia</p>
          <p className="max-w-[230px] text-[13.5px] text-fg-2">Toque num item do {catalogWord(store.kind)} para adicionar. O pedido chega na hora no painel da loja.</p>
        </div>
      ) : (
        <>
          <ul className="no-scrollbar min-h-0 flex-1 divide-y divide-line overflow-y-auto px-5">
            {lines.map((l) => (
              <CartLineRow
                notePlaceholder={notePlaceholder(store.kind, true, store.sweets)}
                single={store.kind === "service"}
                key={l.key}
                line={l}
                product={productsById.get(l.productId)}
                maxQty={lineMaxQty(lines, l, productsById.get(l.productId))}
                color={store.brandColor}
                onQty={(q) => setQty(l.key, q)}
                onAmount={(a) => setAmount(l.key, a)}
                onEdit={() => openEdit(l.key)}
                mark={marks.get(l.key)}
                compact
              />
            ))}
          </ul>
          <div className="border-t border-line px-5 pb-5 pt-4">
            {blocked && (
              // aviso no estilo dos cartões do perfil: pílula, horário em destaque e legenda
              <div className="mb-4 rounded-[18px] bg-sunken/70 px-3.5 pb-3 pt-3">
                <TagPill size="sm" className="gap-1.5">
                  <Moon className="size-3.5" strokeWidth={2.2} />
                  {closed ? "Fechada agora" : "Pedidos pausados"}
                </TagPill>
                <p className="mt-2 text-[16px] font-bold tracking-[-0.02em] text-ink">
                  {closed
                    ? store.openLabel
                    : store.pausedLabel
                      ? `Pedidos pelo app: ${store.pausedLabel}`
                      : store.whatsapp
                        ? "Por enquanto, fale com a loja pelo WhatsApp"
                        : "Por enquanto, sem pedidos pelo app"}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">Sua sacola fica guardada. Você finaliza o pedido quando a loja {closed ? "abrir" : "voltar"}.</p>
              </div>
            )}
            {scheduling && (
              <p className="mb-3 flex items-start gap-2 text-[13px] leading-snug text-fg-2">
                <Moon className="mt-px size-4 shrink-0 text-lavender" />
                <span>
                  <b className="font-semibold text-ink">Fechada agora</b> ({store.openLabel.toLowerCase()}), mas você já pode agendar.
                </span>
              </p>
            )}
            {/* janela baixa: só a frase, para a lista de itens continuar visível */}
            <DealHint className="mb-3 [@media(max-height:719px)]:[&>:is(ul,[data-picks])]:hidden" />
            <TotalsList totals={totals} mode={mode} kind={store.kind} feeHint={feeHint} weigh={weighVerb(lines)} compact />
            <button
              type="button"
              onClick={blocked ? undefined : openCart}
              disabled={blocked}
              className={cn(
                "mt-4 flex h-12 w-full items-center justify-between gap-3 rounded-full px-5 text-[15px] font-semibold transition-colors",
                blocked
                  ? "cursor-not-allowed border-[1.5px] border-line-2 text-fg-2"
                  : "bg-ink text-on-ink hover:bg-ink/90 active:scale-[.99]",
              )}
            >
              <span className="truncate">{closed ? "Finalizar quando abrir" : paused ? "Finalizar quando voltar" : scheduling ? "Agendar pedido" : quoteOnly(lines) ? "Pedir orçamento" : "Finalizar pedido"}</span>
              <span className="shrink-0 tabular-nums">{estimateText(totals.total, totals.estimate, true)}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
