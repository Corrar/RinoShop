"use client";

import { useState } from "react";
import { Check, Clock, Copy, Tag, X } from "lucide-react";
import { couponScope } from "@/lib/cart";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { copyText } from "@/components/site/copy-code-button";
import { toast as notice } from "@/components/ui/toast";
import { couponPillText } from "@/components/site/bits";
import { track } from "@/components/site/track";
import { expiresLabel } from "@/components/site/coupon-stub";
import type { StoreCoupon } from "./types";

/** Cupons da loja em cartões verdes compactos (estilo iFood): copiar código e aplicar na sacola */
export function CouponStrip() {
  const { coupons } = useStorePage();
  if (!coupons.length) return null;
  return (
    <section aria-labelledby="cupons-loja" className="mt-5">
      <h2 id="cupons-loja" className="mb-2.5 text-[18px] font-semibold text-ink">
        Cupons da loja
      </h2>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {coupons.map((c) => (
          <CouponTicket key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
}

function CouponTicket({ c }: { c: StoreCoupon }) {
  const { store, enabled, coupon, applyCoupon, removeCoupon, toast, totals } = useStorePage();
  const [copied, setCopied] = useState(false);
  const applied = coupon?.id === c.id;
  const ends = c.endsAt ? new Date(c.endsAt) : null;
  const label = expiresLabel(ends, undefined, store.tz);
  const soon = /hoje|amanhã|em [1-2] dias/.test(label);

  return (
    <div
      className={cn(
        "flex w-[296px] shrink-0 snap-start flex-col rounded-[20px] bg-card p-3.5 shadow-float sm:w-[320px]",
        applied && "shadow-[0_0_0_1.5px_var(--color-mint),var(--shadow-float)]",
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-mint">
          <Tag className="size-[18px]" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-mint">
            {couponPillText({ discountType: c.discountType, discountValue: c.discountValue }, 1).replace(" disponível", "")}
            {c.mine && <span className="ml-1.5 rounded-full bg-mint-soft px-2 py-0.5 text-[11.5px]">Só seu</span>}
          </p>
          <p className="line-clamp-1 text-[13px] text-fg">{c.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-fg-2">
            {/* o "•" vai junto do item seguinte: ao quebrar a linha não sobra bolinha no fim */}
            <span>{c.minOrder ? `Pedido mín. ${money(c.minOrder)}` : "Sem pedido mínimo"}</span>
            {couponScope(c.discountType) && (
              <span className="whitespace-nowrap">
                <span aria-hidden className="mr-1.5">•</span>
                {couponScope(c.discountType)}
              </span>
            )}
            {c.firstOrderOnly && (
              <span className="whitespace-nowrap font-medium text-ink">
                <span aria-hidden className="mr-1.5">•</span>
                Primeiro pedido
              </span>
            )}
            {(c.oncePerCustomer || c.firstOrderOnly) && store.loggedIn === false && (
              <span className="whitespace-nowrap">
                <span aria-hidden className="mr-1.5">•</span>
                Só com conta
              </span>
            )}
            <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", soon && "font-medium text-coral")}>
              <span aria-hidden className="mr-0.5">•</span>
              <Clock className="size-3" />
              {label}
            </span>
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={async () => {
            if (!(await copyText(c.code))) {
              notice.error(`Não deu para copiar automaticamente. O código é ${c.code}.`);
              return;
            }
            track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: c.id });
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
          }}
          aria-label={`Copiar código ${c.code}`}
          className={cn(
            "inline-flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-full px-3.5 text-[13px] transition-colors",
            copied ? "bg-mint-soft text-mint" : "bg-sunken text-ink hover:bg-raised",
          )}
        >
          <span className="truncate font-semibold tracking-[.03em]">{c.code}</span>
          {copied ? <Check className="size-4 shrink-0" /> : <Copy className="size-4 shrink-0 text-fg-2" />}
        </button>
        {enabled && (
          <button
            type="button"
            aria-pressed={applied}
            aria-label={applied ? `Cupom ${c.code} aplicado. Toque para remover da sacola` : `Aplicar ${c.code} na sacola`}
            title={applied ? "Você aplicou este cupom. Toque para remover." : undefined}
            onClick={() => {
              // o cupom só entra por toque do cliente e fica salvo com a sacola; tocar de novo remove
              if (applied) {
                removeCoupon();
                toast(`${c.code} removido da sacola`, "info");
                return;
              }
              const res = applyCoupon(c.code);
              track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: c.id });
              toast(
                res.ok
                  ? totals.count
                    ? `${c.code} aplicado na sacola`
                    : `${c.code} guardado — vale quando você adicionar itens`
                  : res.message,
                res.ok ? "ok" : "info",
              );
            }}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-[13px] font-semibold transition-[background-color,color,transform] active:scale-[.97]",
              applied ? "bg-mint-soft text-mint hover:bg-[#d9efe1]" : "bg-coral text-white hover:brightness-95",
            )}
          >
            {applied ? (
              <>
                <Check className="size-4" /> Aplicado
                <X aria-hidden className="-mr-1 size-3.5 opacity-70" />
              </>
            ) : (
              "Aplicar"
            )}
          </button>
        )}
      </div>
    </div>
  );
}
