import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import { couponScope } from "@/lib/cart";
import { money } from "@/lib/format";
import { oneLine } from "@/lib/multiline";
import type { CouponCardData } from "@/lib/queries/public";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { freeDeliveryName, type StoreKind } from "@/lib/verticals";
import { discountHeadline } from "./bits";
import { CopyCodeButton } from "./copy-code-button";
import { storeHref } from "./store-card";
import { COUPON_TONES, endsSoon, expiresLabel } from "./coupon-stub";

export { discountHeadline, endsSoon, expiresLabel };

const toneOf = (type: string) => COUPON_TONES[type as keyof typeof COUPON_TONES] ?? COUPON_TONES.GIFT;

/** Quem pode usar: os dois pedem conta (sem ela a sacola recusa), então o aviso vem antes de copiar o código */
const whoRule = (c: CouponCardData) => (c.firstOrderOnly ? "Primeiro pedido, com conta" : c.oncePerCustomer ? "1 por cliente, com conta" : null);

/** Valor do cupom em tipografia grande e apertada: "15% OFF", "R$ 20 OFF", "Frete grátis" */
export function CouponValue({ type, value, kind, className, offClassName }: { type: string; value: number; kind: StoreKind; className?: string; offClassName?: string }) {
  const off = <span className={cn("ml-1 text-[0.42em] font-semibold tracking-normal", offClassName)}>OFF</span>;
  return (
    <span className={cn("inline-flex items-baseline font-bold leading-none tracking-[-0.05em]", className)}>
      {type === "PERCENT" ? (
        <>
          {value}%{off}
        </>
      ) : type === "FIXED" ? (
        <>
          <span className="mr-0.5 text-[0.5em] tracking-normal">R$</span>
          {money(value).replace(/^R\$\s?/, "").replace(",00", "")}
          {off}
        </>
      ) : type === "FREE_DELIVERY" ? (
        // nome mais comprido: letra menor para não passar por baixo da ilustração
        kind === "service" ? <span className="text-[0.6em] tracking-[-0.035em]">{freeDeliveryName(kind)}</span> : <span className="text-[0.82em] tracking-[-0.035em]">Frete grátis</span>
      ) : (
        <span className="text-[0.82em] tracking-[-0.035em]">Brinde</span>
      )}
    </span>
  );
}

/** Picote do tíquete: linha pontilhada com dois recortes na cor do fundo */
export function Perforation({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative h-[18px]", className)}>
      <i className="absolute -left-[9px] top-0 size-[18px] rounded-full bg-bg shadow-[inset_-3px_0_4px_-3px_rgb(0_0_0/.10)]" />
      <i className="absolute -right-[9px] top-0 size-[18px] rounded-full bg-bg shadow-[inset_3px_0_4px_-3px_rgb(0_0_0/.10)]" />
      <span className="absolute inset-x-4 top-1/2 border-t-[1.5px] border-dashed border-line-2" />
    </div>
  );
}

/**
 * Cupom em tíquete vertical, no estilo do app: balão branco com o valor em tipo
 * grande, ilustração 3D num círculo suave, picote e o código numa pílula cinza.
 */
export function CouponCard({
  coupon,
  source = "COUPONS",
  className,
}: {
  coupon: CouponCardData;
  /** mantido por compatibilidade */
  index?: number;
  source?: EventSource;
  className?: string;
}) {
  const soon = endsSoon(coupon.endsAt);
  const tone = toneOf(coupon.discountType);
  const who = whoRule(coupon);
  const written = oneLine(coupon.description);
  return (
    <article className={cn("relative flex flex-col rounded-[20px] bg-card shadow-float sm:rounded-[26px]", className)}>
      <div className="flex items-start gap-3 px-3.5 pt-3 sm:px-4 sm:pt-4">
        <div className="min-w-0 flex-1">
          <Link href={storeHref(coupon.store.slug, source)} className="hit-y group relative inline-flex max-w-full items-center gap-2">
            <StoreLogo
              name={coupon.store.name}
              logoUrl={coupon.store.logoUrl}
              color={coupon.store.brandColor}
              size={24}
              className="max-sm:size-5! max-sm:text-[7.5px]!"
            />
            <span className="truncate text-[12.5px] font-medium text-fg-2 group-hover:text-ink sm:text-[13px]">{coupon.store.name}</span>
            <ChevronRight className="-ml-1 size-3.5 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <p className={cn("mt-1.5 sm:mt-3", tone.text)}>
            <CouponValue type={coupon.discountType} value={coupon.discountValue} kind={coupon.store.kind} className="text-[27px] sm:text-[34px]" />
          </p>
          <p className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug text-ink sm:mt-1.5 sm:text-[14px]">{coupon.title}</p>
        </div>
        <span className={cn("grid size-11 shrink-0 sm:size-[58px] place-items-center rounded-full", tone.bg)}>
          <Emoji char={tone.emoji} className="rotate-[-8deg] text-[24px] drop-shadow-[0_6px_6px_rgb(0_0_0/.14)] sm:text-[32px]" />
        </span>
      </div>
      {/* regras que a loja escreveu, sem cortar: o cliente precisa ler antes de copiar */}
      {written && <p className="px-3.5 pt-1 text-[12.5px] leading-snug text-fg-2 [overflow-wrap:anywhere] sm:px-4 sm:pt-1.5 sm:text-[13px]">{written}</p>}

      <span aria-hidden className="min-h-1 flex-1 sm:min-h-2" />
      <Perforation className="my-1 sm:my-2.5" />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 px-3.5 pb-3.5 sm:gap-2.5 sm:px-4 sm:pb-4">
        {/* o "•" fica no recuo à esquerda de cada item: o do começo da linha cai fora da caixa e some */}
        <div className="overflow-hidden">
          <p className="-ml-3.5 flex flex-wrap items-center gap-y-0.5 text-[12px] text-fg-2 sm:gap-y-1 sm:text-[12.5px]">
            <span className={cn("inline-flex items-center gap-1 pl-3.5", soon && "font-semibold text-coral")}>
              <Clock className="size-3.5" />
              {expiresLabel(coupon.endsAt, undefined, storeZone(coupon.store.state))}
            </span>
            <Fact>{coupon.minOrder ? `Pedido mín. ${money(coupon.minOrder)}` : "Sem pedido mínimo"}</Fact>
            {couponScope(coupon.discountType, coupon.store.kind) && <Fact>{couponScope(coupon.discountType, coupon.store.kind)}</Fact>}
            {who && <Fact className="font-medium text-ink">{who}</Fact>}
          </p>
        </div>
        <CopyCodeButton code={coupon.code} storeId={coupon.store.id} couponId={coupon.id} source={source} className="hit relative h-10 w-full sm:h-11" />
      </div>
    </article>
  );
}

/** Uma regra do cupom, com o "•" no recuo da esquerda */
function Fact({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn("relative whitespace-nowrap pl-3.5", className)}>
      <span aria-hidden className="absolute left-[4px] text-fg-3">•</span>
      {children}
    </span>
  );
}

/** Cupom em destaque (o maior desconto do momento), com tipografia gigante */
export function CouponSpotlight({ coupon, source = "COUPONS", className }: { coupon: CouponCardData; source?: EventSource; className?: string }) {
  const tone = toneOf(coupon.discountType);
  const who = whoRule(coupon)?.toLowerCase();
  const written = oneLine(coupon.description);
  return (
    <article className={cn("relative isolate flex flex-col overflow-hidden rounded-[22px] bg-card shadow-float sm:rounded-[30px]", className)}>
      <div className="relative px-4 pt-4 sm:px-7 sm:pt-7">
        <span aria-hidden className={cn("absolute -right-8 -top-8 -z-10 size-[140px] rounded-full sm:-right-6 sm:-top-6 sm:size-[250px]", tone.bg)} />
        <Emoji
          char={tone.emoji}
          className="bob absolute right-4 top-4 text-[46px] drop-shadow-[0_14px_14px_rgb(0_0_0/.18)] sm:right-10 sm:top-10 sm:text-[92px]"
        />
        <p className="eyebrow">Maior desconto agora</p>
        <p className="mt-1.5 text-ink sm:mt-3">
          <CouponValue type={coupon.discountType} value={coupon.discountValue} kind={coupon.store.kind} className="text-[44px] sm:text-[88px]" offClassName="text-muted" />
        </p>
        <p className="mt-1.5 max-w-[30ch] text-[15px] font-medium leading-snug text-ink sm:mt-2 sm:text-[18px]">{coupon.title}</p>
        {written && <p className="mt-1 max-w-[62ch] text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere] sm:text-[14px]">{written}</p>}
        <Link href={storeHref(coupon.store.slug, source)} className="hit-y group relative mt-2 inline-flex max-w-full items-center gap-2 sm:mt-3">
          <StoreLogo
            name={coupon.store.name}
            logoUrl={coupon.store.logoUrl}
            color={coupon.store.brandColor}
            size={26}
            className="max-sm:size-[22px]! max-sm:text-[8px]!"
          />
          <span className="truncate text-[13px] font-medium text-fg-2 group-hover:text-ink sm:text-[14px]">{coupon.store.name}</span>
          <ChevronRight className="-ml-1 size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      <span aria-hidden className="min-h-1 flex-1 sm:min-h-3" />
      <Perforation className="my-2 sm:my-4" />
      <div className="grid gap-2.5 px-4 pb-4 sm:flex sm:items-center sm:gap-4 sm:px-7 sm:pb-6">
        <CopyCodeButton code={coupon.code} storeId={coupon.store.id} couponId={coupon.id} source={source} className="h-11 w-full sm:h-12 sm:w-[300px] sm:shrink-0" />
        <div className="overflow-hidden">
          <p className="-ml-3.5 flex flex-wrap items-center gap-y-0.5 text-[12.5px] text-fg-2 sm:text-[13px]">
            <span className="inline-flex items-center gap-1.5 pl-3.5">
              <Clock className="size-3.5 sm:size-4" />
              {expiresLabel(coupon.endsAt, undefined, storeZone(coupon.store.state))}
            </span>
            <Fact>{coupon.minOrder ? `mín. ${money(coupon.minOrder)}` : "sem mínimo"}</Fact>
            {couponScope(coupon.discountType, coupon.store.kind) && <Fact>{couponScope(coupon.discountType, coupon.store.kind)!.toLowerCase()}</Fact>}
            {who && <Fact className="font-medium text-ink">{who}</Fact>}
          </p>
        </div>
      </div>
    </article>
  );
}
