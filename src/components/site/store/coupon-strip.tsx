"use client";

import { useId, useState } from "react";
import { Check, Clock, Copy, Tag, X } from "lucide-react";
import { couponScope, nothingPriced } from "@/lib/cart";
import { money } from "@/lib/format";
import { cleanMultiline, oneLine } from "@/lib/multiline";
import { cn } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";
import { useStorePage } from "@/components/site/cart/cart-context";
import { copyText } from "@/components/site/copy-code-button";
import { toast as notice } from "@/components/ui/toast";
import { couponPillText } from "@/components/site/bits";
import { track } from "@/components/site/track";
import { expiresLabel } from "@/components/site/coupon-stub";
import { Sheet, SheetHeader } from "./sheet";
import type { StoreCoupon } from "./types";

/**
 * Cupons da loja (estilo iFood). No celular, cartões baixos lado a lado: o toque abre a folha com
 * todas as regras, o código e o Aplicar (ninguém aplica sem ver a condição). Do tablet para cima,
 * o cartão completo, com copiar e aplicar à vista.
 */
export function CouponStrip() {
  const { coupons } = useStorePage();
  // o cupom fica guardado ao fechar: a folha some com animação ainda mostrando as regras
  const [viewId, setViewId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  if (!coupons.length) return null;
  const viewing = coupons.find((c) => c.id === viewId) ?? null;
  return (
    <section aria-labelledby="cupons-loja" className="mt-4 sm:mt-5">
      <h2 id="cupons-loja" className="mb-2 text-[16px] font-semibold text-ink sm:mb-2.5 sm:text-[18px]">
        Cupons da loja
      </h2>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 pt-0.5 sm:hidden">
        {coupons.map((c) => (
          <CouponCardlet
            key={c.id}
            c={c}
            onOpen={() => {
              setViewId(c.id);
              setOpen(true);
            }}
          />
        ))}
      </div>
      <div className="hidden flex-wrap gap-2.5 pb-1 sm:flex">
        {coupons.map((c) => (
          <CouponTicket key={c.id} c={c} />
        ))}
      </div>
      <Sheet open={open && viewing !== null} onClose={() => setOpen(false)} labelledBy={titleId} size="sm">
        {viewing && <CouponDetails key={viewing.id} c={viewing} titleId={titleId} onClose={() => setOpen(false)} />}
      </Sheet>
    </section>
  );
}

/** "Cupom de 5%", "Cupom de entrega grátis"… */
const couponName = (c: StoreCoupon, kind: StoreKind) => couponPillText({ discountType: c.discountType, discountValue: c.discountValue }, 1, kind).replace(" disponível", "");
const minText = (c: StoreCoupon) => (c.minOrder ? `Pedido mín. ${money(c.minOrder)}` : "Sem pedido mínimo");

/** A condição que cabe no cartão baixo; o resto está na folha */
function shortRule(c: StoreCoupon) {
  const min = c.minOrder ? `mín. ${money(c.minOrder).replace(",00", "")}` : null;
  if (c.mine) return `Só seu • ${c.firstOrderOnly ? "1º pedido" : (min ?? "sem mínimo")}`;
  if (c.firstOrderOnly) return min ? `1º pedido • ${min}` : "Primeiro pedido";
  return min ? min.replace("mín.", "Mínimo") : "Sem pedido mínimo";
}

/** Copiar o código e aplicar (ou tirar) da sacola: a mesma regra no cartão grande e na folha */
function useCoupon(c: StoreCoupon) {
  const { store, lines, enabled, coupon, applyCoupon, removeCoupon, toast, totals } = useStorePage();
  const [copied, setCopied] = useState(false);
  const label = expiresLabel(c.endsAt ? new Date(c.endsAt) : null, undefined, store.tz);
  return {
    store,
    enabled,
    applied: coupon?.id === c.id,
    copied,
    label,
    soon: /hoje|amanhã|em [1-2] dias/.test(label),
    accountOnly: (c.oncePerCustomer || c.firstOrderOnly) && store.loggedIn === false,
    async copy() {
      if (!(await copyText(c.code))) {
        notice.error(`Não deu para copiar automaticamente. O código é ${c.code}.`);
        return;
      }
      track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: c.id });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    },
    // o cupom só entra por toque do cliente e fica salvo com a sacola
    apply() {
      const res = applyCoupon(c.code);
      track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: c.id });
      if (res.ok) toast(totals.count && !nothingPriced(lines) ? (totals.deal ? `${c.code} na sacola. Vale o maior desconto: ele ou a promoção do dia.` : `${c.code} aplicado na sacola`) : `${c.code} guardado. Ele vale quando a sacola tiver um item com preço.`, "ok");
      return res;
    },
    remove() {
      removeCoupon();
      toast(`${c.code} removido da sacola`, "info");
    },
    toast,
  };
}

/** Cartão baixo do celular: o que o cupom dá e a condição principal; o toque abre as regras */
function CouponCardlet({ c, onOpen }: { c: StoreCoupon; onOpen: () => void }) {
  const { store, coupon, totals } = useStorePage();
  const applied = coupon?.id === c.id;
  // aplicado, mas ainda sem valer (falta o mínimo ou entrar na conta): a condição continua à vista
  const pending = applied && !totals.coupon?.valid;
  // a promoção do dia desconta mais: o cupom fica para outro pedido
  const held = applied && totals.heldCoupon === c.code;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={cn(
        "press relative flex min-h-14 w-[172px] shrink-0 snap-start items-center gap-2 rounded-[16px] bg-card p-2.5 text-left shadow-float",
        applied && "shadow-[0_0_0_1.5px_var(--color-mint),var(--shadow-float)]",
      )}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-mint-soft text-mint">
        {applied ? <Check className="size-[17px]" strokeWidth={2.6} aria-hidden /> : <Tag className="size-4" strokeWidth={2} aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] font-semibold leading-[1.2] text-mint">{couponName(c, store.kind)}</span>
        <span className="sr-only">, </span>
        <span className={cn("mt-0.5 line-clamp-2 text-[11.5px] leading-tight", applied && !pending ? "font-semibold text-mint" : "text-fg-2")}>
          {!applied ? shortRule(c) : held ? "Guardado para outro pedido" : !pending ? "Aplicado" : totals.count > 0 && totals.coupon?.needsLogin ? "Aplicado • falta entrar" : `Aplicado • ${shortRule(c).replace(/^./, (l) => l.toLowerCase())}`}
        </span>
        <span className="sr-only">. {c.title}. Ver regras do cupom {c.code}</span>
      </span>
    </button>
  );
}

/** Folha do cupom no celular: regras completas, código para copiar e Aplicar */
export function CouponDetails({ c, titleId, onClose }: { c: StoreCoupon; titleId: string; onClose: () => void }) {
  const { store, enabled, applied, copied, label, soon, accountOnly, copy, apply, remove } = useCoupon(c);
  const [error, setError] = useState<string | null>(null);
  const rules = [minText(c), couponScope(c.discountType, store.kind), c.firstOrderOnly && "Primeiro pedido", accountOnly && "Só com conta"].filter(Boolean) as string[];
  const written = cleanMultiline(c.description);
  return (
    <>
      <SheetHeader
        title={
          <>
            {couponName(c, store.kind)}
            {c.mine && <span className="ml-1.5 inline-block rounded-full bg-mint-soft px-2 py-0.5 align-[1px] text-[11.5px] text-mint">Só seu</span>}
          </>
        }
        titleId={titleId}
        onClose={onClose}
      />
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">
        <p className="text-[14px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{c.title}</p>
        {written && <p className="mt-1 whitespace-pre-line text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{written}</p>}
        <ul className="mt-2 grid gap-1.5 text-[13px] leading-snug text-fg-2">
          {rules.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <Check aria-hidden className="mt-px size-4 shrink-0 text-mint" strokeWidth={2.2} />
              {r}
            </li>
          ))}
          <li className={cn("flex items-start gap-2", soon && "font-medium text-coral")}>
            <Clock aria-hidden className="mt-px size-4 shrink-0" strokeWidth={2.2} />
            {label}
          </li>
        </ul>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copiar código ${c.code}`}
          className={cn(
            "mt-3.5 flex h-11 w-full items-center justify-between gap-2 rounded-full px-4 text-[14px] transition-colors",
            copied ? "bg-mint-soft text-mint" : "bg-sunken text-ink hover:bg-raised",
          )}
        >
          <span className="truncate font-semibold tracking-[.03em]">{c.code}</span>
          <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium", !copied && "text-fg-2")}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copiado" : "Copiar"}
          </span>
        </button>
        {error && (
          <p role="alert" className="mt-2.5 text-[12.5px] leading-snug text-danger">
            {error}
          </p>
        )}
        {enabled && (
          <button
            type="button"
            onClick={() => {
              if (applied) remove();
              else {
                const res = apply();
                // não valeu: o motivo aparece aqui, sem fechar a folha
                if (!res.ok) return setError(res.message);
              }
              onClose();
            }}
            aria-label={applied ? `Cupom ${c.code} aplicado. Toque para remover da sacola` : `Aplicar ${c.code} na sacola`}
            className={cn(
              "press mt-2.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-full px-5 text-[14.5px] font-semibold",
              applied ? "bg-mint-soft text-mint" : "bg-coral text-white",
            )}
          >
            {applied ? (
              <>
                <Check className="size-4" aria-hidden /> Aplicado
                <X aria-hidden className="size-4 opacity-70" />
              </>
            ) : (
              "Aplicar"
            )}
          </button>
        )}
      </div>
    </>
  );
}

/** Cartão completo (tablet e computador) */
function CouponTicket({ c }: { c: StoreCoupon }) {
  const { store, enabled, applied, copied, label, soon, accountOnly, copy, apply, remove, toast } = useCoupon(c);
  const written = oneLine(c.description);

  return (
    <div
      className={cn(
        "flex w-[320px] shrink-0 flex-col rounded-[20px] bg-card p-3.5 shadow-float",
        applied && "shadow-[0_0_0_1.5px_var(--color-mint),var(--shadow-float)]",
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-mint">
          <Tag className="size-[18px]" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-mint">
            {couponName(c, store.kind)}
            {c.mine && <span className="ml-1.5 rounded-full bg-mint-soft px-2 py-0.5 text-[11.5px]">Só seu</span>}
          </p>
          <p className="line-clamp-1 text-[13px] text-fg">{c.title}</p>
          {written && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{written}</p>}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-fg-2">
            {/* o "•" vai junto do item seguinte: ao quebrar a linha não sobra bolinha no fim */}
            <span>{minText(c)}</span>
            {couponScope(c.discountType, store.kind) && (
              <span className="whitespace-nowrap">
                <span aria-hidden className="mr-1.5">•</span>
                {couponScope(c.discountType, store.kind)}
              </span>
            )}
            {c.firstOrderOnly && (
              <span className="whitespace-nowrap font-medium text-ink">
                <span aria-hidden className="mr-1.5">•</span>
                Primeiro pedido
              </span>
            )}
            {accountOnly && (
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
      <div className="mt-auto flex items-center gap-2 pt-2.5">
        <button
          type="button"
          onClick={() => void copy()}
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
              // tocar de novo remove
              if (applied) return remove();
              const res = apply();
              if (!res.ok) toast(res.message, "info");
            }}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-[13px] font-semibold transition-[background-color,color,transform] active:scale-[.97]",
              applied ? "bg-mint-soft text-mint hover:brightness-95" : "bg-coral text-white hover:brightness-95",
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
