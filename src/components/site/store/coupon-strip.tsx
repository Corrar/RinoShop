"use client";

import { useState } from "react";
import { Check, Copy, Gift, Clock, TicketPercent } from "lucide-react";
import { VIVID } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { copyText } from "@/components/site/copy-code-button";
import { track } from "@/components/site/track";
import type { StoreCoupon } from "./types";

function expiresLabel(endsAt: Date | null) {
  if (!endsAt) return "Sem data para acabar";
  const days = Math.ceil((endsAt.getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return "Acaba hoje";
  if (days === 1) return "Acaba amanhã";
  if (days <= 7) return `Acaba em ${days} dias`;
  return `Até ${date(endsAt, { day: "2-digit", month: "short" })}`;
}

const PALETTE = [VIVID.amber, VIVID.lavender, "#9BE3C5", VIVID.sky, "#FFB3C7", VIVID.bone];

function stub(c: StoreCoupon): { big: React.ReactNode; small: string } {
  if (c.discountType === "PERCENT") return { big: `${c.discountValue}%`, small: "OFF" };
  if (c.discountType === "FIXED") return { big: money(c.discountValue).replace(",00", "").replace(/ /g, ""), small: "OFF" };
  if (c.discountType === "FREE_DELIVERY") return { big: "Frete", small: "grátis" };
  return { big: <Gift className="size-7" strokeWidth={2.2} />, small: "Brinde" };
}

/** Faixa horizontal de cupons em formato de ticket: "Copiar" e "Aplicar na sacola" */
export function CouponStrip() {
  const { coupons } = useStorePage();
  if (!coupons.length) return null;
  return (
    <section aria-labelledby="cupons-loja" className="mt-8">
      <h2 id="cupons-loja" className="mb-3 flex items-center gap-2 font-display text-[20px] font-bold tracking-[-0.035em]">
        <TicketPercent className="size-[18px] text-coral" /> Cupons desta loja
      </h2>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {coupons.map((c, i) => (
          <CouponTicket key={c.id} c={c} color={PALETTE[i % PALETTE.length]} />
        ))}
      </div>
    </section>
  );
}

function CouponTicket({ c, color }: { c: StoreCoupon; color: string }) {
  const { store, enabled, coupon, applyCoupon, toast, totals } = useStorePage();
  const [copied, setCopied] = useState(false);
  const applied = coupon?.id === c.id;
  const s = stub(c);
  const ends = c.endsAt ? new Date(c.endsAt) : null;
  const label = expiresLabel(ends);
  const soon = /hoje|amanhã|em [1-2] dias/.test(label);

  return (
    <div className="relative flex w-[322px] shrink-0 snap-start overflow-hidden rounded-[22px] sm:w-[372px]">
      {/* canhoto vívido */}
      <div
        className="flex w-[92px] shrink-0 flex-col items-center justify-center px-2 text-center text-ink shadow-[inset_0_1px_0_rgb(255_255_255/.45)]"
        style={{ background: color }}
      >
        <span className="font-display text-[26px] font-bold leading-none tracking-[-0.05em]">{s.big}</span>
        <span className="mt-1 font-mono text-[10.5px] font-semibold uppercase tracking-[.14em] opacity-70">{s.small}</span>
      </div>
      {/* recortes do ticket */}
      <i aria-hidden className="absolute left-[83px] top-[-9px] z-10 size-[18px] rounded-full bg-bg" />
      <i aria-hidden className="absolute bottom-[-9px] left-[83px] z-10 size-[18px] rounded-full bg-bg" />
      <i aria-hidden className="absolute bottom-3 left-[91.5px] top-3 z-10 border-l-[1.5px] border-dashed border-bg/90" />

      {/* corpo */}
      <div className="flex min-w-0 flex-1 flex-col rounded-r-[22px] border-y-[.5px] border-r-[.5px] border-line-2 bg-card py-3 pl-4 pr-3">
        <p className="line-clamp-1 text-[13.5px] font-semibold leading-snug">{c.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-fg-3">
          <span>{c.minOrder ? `Mín. ${money(c.minOrder)}` : "Sem mínimo"}</span>
          <span aria-hidden>·</span>
          <span className={cn("inline-flex items-center gap-1", soon && "font-semibold text-coral")}>
            <Clock className="size-3" />
            {label}
          </span>
        </p>
        <div className="mt-auto flex items-center gap-1.5 pt-2.5">
          <button
            type="button"
            onClick={async () => {
              await copyText(c.code);
              track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: c.id });
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            }}
            aria-label={`Copiar código ${c.code}`}
            className={cn(
              "inline-flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-dashed px-2.5 font-mono text-[12px] font-semibold tracking-[.06em] transition-colors",
              copied ? "border-mint/50 bg-mint/10 text-mint" : "border-line-2 text-fg hover:bg-hover",
            )}
          >
            {copied ? <Check className="size-3.5 shrink-0" /> : <Copy className="size-3.5 shrink-0 text-fg-3" />}
            <span className="truncate">{copied ? "Copiado" : c.code}</span>
          </button>
          {enabled && (
            <button
              type="button"
              disabled={applied}
              aria-label={applied ? `Cupom ${c.code} aplicado` : `Aplicar ${c.code} na sacola`}
              onClick={() => {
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
                "inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold transition-[background-color,transform] duration-200 ease-spring active:scale-95",
                applied ? "bg-mint/15 text-mint" : "bg-fg text-ink hover:bg-white",
              )}
            >
              {applied ? (
                <>
                  <Check className="size-3.5" /> Aplicado
                </>
              ) : (
                <>
                  <span className="sm:hidden">Aplicar</span>
                  <span className="hidden sm:inline">Aplicar na sacola</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
