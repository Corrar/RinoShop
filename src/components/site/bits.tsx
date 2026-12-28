import Link from "next/link";
import type { ReactNode } from "react";
import { Star } from "lucide-react";
import { deliveryTimeText, feeRangeText, freeDelivery, type FeeRange } from "@/lib/delivery-text";
import { money } from "@/lib/format";
import { isMonthly, monthlyText, priceUnit, type PriceExtra } from "@/lib/list-price";
import { promoOf } from "@/lib/price-type";
import { cn } from "@/lib/utils";
import { deliveryLabel, freeDeliveryName, type StoreKind } from "@/lib/verticals";
import type { HighlightPart } from "@/lib/search";

/* Pequenos blocos visuais do app público (estilo iFood; todos server-friendly) */

export const ratingText = (v: number) => v.toFixed(1).replace(".", ",");

/** Cor do número da nota: âmbar escuro com 5,4:1 no cinza da página (AA para texto pequeno) */
export const RATING_TEXT = "text-rating";

/**
 * Pílula clara flutuante (chips, atalhos, filtros) — desenho do fivebot:
 * fundo claro com sombra suave; ativa ganha contorno escuro.
 */
const pillBase = (on: boolean) =>
  cn(
    "inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-card shadow-float",
    "transition-[box-shadow,color,transform] duration-200 active:scale-[.96] motion-reduce:active:scale-100",
    on
      ? "font-medium text-ink shadow-[0_0_0_1.5px_var(--color-ink),var(--shadow-float)]"
      : "text-fg hover:text-ink hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)]",
  );
export const pill = (on = false) => cn(pillBase(on), "gap-2 text-[14px]");

/**
 * A mesma pílula nas telas do cliente: menor no celular (36px de altura), com toque de 44px.
 * Dentro de um trilho que rola, o trilho precisa de 4px de folga em cima e embaixo (CHIP_RAIL).
 */
export const chip = (on = false) => cn(pillBase(on), "hit-y relative h-9 gap-1.5 text-[13px] sm:gap-2 sm:text-[14px]");

/** folga para a área de toque das pílulas: sem ela o trilho ganharia rolagem na vertical (soma 4px em cima) */
export const CHIP_RAIL = "max-sm:-mb-1 max-sm:py-1";

/** ★ 4,8 (estrela âmbar + número âmbar escuro) */
export function Rating({ value, count, className }: { value: number; count?: number; className?: string }) {
  if (!count) return <span className={cn("font-medium text-lavender", className)}>Novidade</span>;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-[3px]", className)}>
      <Star className="size-3 fill-amber text-amber sm:size-[13px]" strokeWidth={0} />
      <span className={cn("font-medium", RATING_TEXT)}>{ratingText(value)}</span>
    </span>
  );
}

/** Separador "•" das linhas de metadados */
export function Dot({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("px-[5px] text-[10px] text-fg-3", className)}>
      •
    </span>
  );
}

/** Selo discreto "Patrocinado" (texto cinza pequeno, como no iFood) */
export function SponsoredTag({ className }: { className?: string }) {
  return <span className={cn("text-[11px] font-medium text-fg-3", className)}>Patrocinado</span>;
}

/** Texto com trechos realçados (vindos da busca) */
export function Highlight({ parts, className }: { parts: HighlightPart[]; className?: string }) {
  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="bg-transparent font-semibold text-ink">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
}

/** Cabeçalho de seção estilo iFood: título 16px no celular (22px no computador) + "Ver mais" */
export function SectionHeader({
  title,
  caption,
  href,
  linkLabel = "Ver mais",
  className,
}: {
  title: ReactNode;
  caption?: ReactNode;
  href?: string;
  linkLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-2.5 flex items-end justify-between gap-4 sm:mb-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[22px] sm:tracking-[-0.025em]">{title}</h2>
        {caption && <p className="mt-0.5 text-[12.5px] text-fg-2 sm:text-[13px]">{caption}</p>}
      </div>
      {href && (
        <Link href={href} className="hit relative inline-flex h-7 shrink-0 items-center rounded-full bg-sunken px-3 text-[12px] font-medium text-ink transition-colors hover:bg-raised sm:h-8 sm:px-3.5 sm:text-[13px]">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

/** "15% OFF", "R$ 20 OFF", "Frete grátis", "Brinde" */
export function discountHeadline(type: string, value: number) {
  if (type === "PERCENT") return `${value}% OFF`;
  if (type === "FIXED") return `${money(value).replace(",00", "")} OFF`;
  if (type === "FREE_DELIVERY") return "Frete grátis";
  return "Brinde";
}

/** Valor curto do cupom para selos: "R$ 8", "15%", "Frete" ("Taxa" em serviço, que não tem frete), "Brinde" */
export function couponShort(type: string, value: number, kind: StoreKind) {
  if (type === "PERCENT") return `${value}%`;
  if (type === "FIXED") return money(value).replace(",00", "");
  if (type === "FREE_DELIVERY") return kind === "service" ? "Taxa" : "Frete";
  return "Brinde";
}

/** "Cupom de R$ 8 disponível" (texto da pílula verde das linhas) */
export function couponPillText(t: { discountType: string; discountValue: number } | null, count: number, kind: StoreKind) {
  if (!t) return count > 1 ? `${count} cupons disponíveis` : "Cupom disponível";
  if (t.discountType === "FREE_DELIVERY") return `Cupom de ${freeDeliveryName(kind).toLowerCase()}`;
  if (t.discountType === "GIFT") return "Cupom com brinde";
  return `Cupom de ${couponShort(t.discountType, t.discountValue, kind)} disponível`;
}

/**
 * Tempo + taxa curtos ("40–50 min", "R$ 4,00" | "R$ 4,00 a R$ 7,00" | "Grátis").
 * Serviço diz onde atende no lugar do tempo, com as palavras da página da loja ("No seu endereço").
 */
export function deliveryParts(s: {
  kind: StoreKind;
  deliveryAvailable: boolean;
  feeRange: FeeRange;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
}): { lead: string | null; fee: string | null; free: boolean } {
  if (!s.deliveryAvailable) return { lead: null, fee: null, free: false };
  const free = freeDelivery(s);
  const fee = s.feeRange.max == null ? null : free ? "Grátis" : feeRangeText(s.feeRange);
  return { lead: s.kind === "service" ? deliveryLabel(s.kind) : deliveryTimeText(s.deliveryTimeMin, s.deliveryTimeMax), fee, free };
}

/** Trilho horizontal: mora em rail.tsx (é client, por causa das setas do desktop) */
export { Rail } from "./rail";

/** Preço com promoção (promo em verde negrito + cheio riscado) */
export function Price({
  price,
  promoPrice,
  priceType,
  unit,
  max,
  pack,
  about,
  className,
}: {
  price: number;
  promoPrice?: number | null;
  /** FROM ("a partir de") ou QUOTE (sob orçamento); ausente = preço fechado */
  priceType?: string | null;
  className?: string;
} & PriceExtra) {
  const promo = promoOf({ price, promoPrice, priceType, max });
  const now = promo ? promoPrice! : price;
  const per = priceUnit({ unit, pack });
  // veículo sem preço publicado
  if (priceType === "ASK") return <span className={cn("font-semibold text-ink", className)}>A combinar</span>;
  if (priceType === "QUOTE") return (
      <span className={cn("font-semibold text-ink", className)}>
        Sob orçamento{about ? <span className="text-[11.5px] font-normal text-fg-2 sm:text-[12px]"> · a partir de {money(about)}</span> : null}
      </span>
    );
  if (isMonthly({ pack })) return <span className={cn("font-semibold text-ink", className)}>{monthlyText(price)}</span>;
  if (price === 0 && !promo) return <span className={cn("font-semibold text-mint", className)}>Grátis</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", className)}>
      {priceType === "FROM" && <span className="text-[11.5px] font-normal text-fg-2 sm:text-[12px]">a partir de</span>}
      <b className={cn("font-semibold", promo ? "text-mint" : "text-ink")}>
        {money(now)}
        {priceType !== "FROM" && max != null && max > now && ` a ${money(max)}`}
      </b>
      {per && now > 0 && <span className="text-[11.5px] font-normal text-fg-2 sm:text-[12px]">{per}</span>}
      {promo && <s className="text-[11.5px] text-fg-3 sm:text-[12px]">{promo.was}</s>}
    </span>
  );
}

/** Selo verde do desconto: "-22%" ou "Promoção" (promoLabel) */
export function OffPill({ label, className }: { label: string; className?: string }) {
  if (!label) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-mint-soft px-1.5 py-px text-[11px] font-semibold leading-[1.35] text-mint",
        className,
      )}
    >
      {label}
    </span>
  );
}
