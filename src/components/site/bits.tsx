import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Star } from "lucide-react";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { HighlightPart } from "@/lib/search";

/* Pequenos blocos visuais do app público (estilo iFood; todos server-friendly) */

export const ratingText = (v: number) => v.toFixed(1).replace(".", ",");

/** Cor do número da nota (âmbar escuro legível sobre branco, como no iFood) */
export const RATING_TEXT = "text-[#D69A00]";

/**
 * Pílula clara flutuante (chips, atalhos, filtros) — desenho do fivebot:
 * fundo claro com sombra suave; ativa ganha contorno escuro.
 */
export const pill = (on = false) =>
  cn(
    "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-card text-[14px] shadow-float",
    "transition-[box-shadow,color,transform] duration-200 active:scale-[.96] motion-reduce:active:scale-100",
    on
      ? "font-medium text-ink shadow-[0_0_0_1.5px_var(--color-ink),var(--shadow-float)]"
      : "text-fg hover:text-ink hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)]",
  );

/** ★ 4,8 (estrela âmbar + número âmbar escuro) */
export function Rating({ value, count, className }: { value: number; count?: number; className?: string }) {
  if (!count) return <span className={cn("font-medium text-lavender", className)}>Novidade</span>;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-[3px]", className)}>
      <Star className="size-[13px] fill-amber text-amber" strokeWidth={0} />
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

/** Cabeçalho de seção estilo iFood: título 18–20px semibold + "Ver mais" vermelho */
export function SectionHeader({
  title,
  caption,
  href,
  linkLabel = "Ver mais",
  icon,
  dark,
  className,
}: {
  title: ReactNode;
  caption?: ReactNode;
  href?: string;
  linkLabel?: string;
  /** emoji/ícone num círculo à esquerda do título */
  icon?: ReactNode;
  /** sobre faixa escura */
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex items-center justify-between gap-3", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span
            aria-hidden
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-full text-[24px] leading-none",
              dark ? "bg-white/10" : "bg-white/75 shadow-[0_6px_16px_-10px_rgb(30_28_24/.35)]",
            )}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className={cn("text-[19px] font-semibold leading-tight tracking-[-0.025em] sm:text-[22px]", dark ? "text-white" : "text-ink")}>
            {title}
          </h2>
          {caption && <p className={cn("mt-0.5 text-[13px]", dark ? "text-white/60" : "text-fg-2")}>{caption}</p>}
        </div>
      </div>
      {href && (
        <Link
          href={href}
          className={cn(
            "inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors",
            dark ? "bg-white/12 text-white hover:bg-white/20" : "bg-white/70 text-ink hover:bg-white",
          )}
        >
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

/*
 * Faixas coloridas da home: cada seção ganha um tom próprio para o olho separar
 * "ranking", "ofertas", "lojas", "cupons"… em vez de ver um bloco cinza só.
 * --notch é a cor dos recortes do cupom (precisa ser igual ao fundo da faixa);
 * --art-bg clareia o fundo das fotos de produto sobre a cor.
 */
export const BAND_TONES = {
  amber: "bg-[linear-gradient(180deg,#fcefd6_0%,#fbf3e4_100%)] [--notch:#fbf3e4] [--art-bg:rgb(255_255_255/.72)]",
  coral: "bg-[linear-gradient(180deg,#fde4dd_0%,#fcece7_100%)] [--notch:#fcece7] [--art-bg:rgb(255_255_255/.72)]",
  ink: "bg-[#1d1c1a] [--notch:#1d1c1a]",
  lavender: "bg-[linear-gradient(180deg,#ece6fb_0%,#f2eefc_100%)] [--notch:#f2eefc] [--art-bg:rgb(255_255_255/.72)]",
  mint: "bg-[linear-gradient(180deg,#dcefe3_0%,#e8f4ec_100%)] [--notch:#e8f4ec] [--art-bg:rgb(255_255_255/.72)]",
} as const;

export function Band({
  tone,
  className,
  children,
  ...rest
}: { tone: keyof typeof BAND_TONES; className?: string; children: ReactNode } & ComponentProps<"section">) {
  return (
    <section
      {...rest}
      className={cn(
        "relative -mx-4 overflow-hidden rounded-[28px] px-4 pb-5 pt-5 sm:mx-0 sm:px-6 sm:pb-6 lg:px-7 lg:pt-6",
        BAND_TONES[tone],
        className,
      )}
    >
      {children}
    </section>
  );
}

/** "15% OFF", "R$ 20 OFF", "Frete grátis", "Brinde" */
export function discountHeadline(type: string, value: number) {
  if (type === "PERCENT") return `${value}% OFF`;
  if (type === "FIXED") return `${money(value).replace(",00", "")} OFF`;
  if (type === "FREE_DELIVERY") return "Frete grátis";
  return "Brinde";
}

/** Valor curto do cupom para selos: "R$ 8", "15%", "Frete", "Brinde" */
export function couponShort(type: string, value: number) {
  if (type === "PERCENT") return `${value}%`;
  if (type === "FIXED") return money(value).replace(",00", "");
  if (type === "FREE_DELIVERY") return "Frete";
  return "Brinde";
}

/** "Cupom de R$ 8 disponível" (texto da pílula verde das linhas) */
export function couponPillText(t: { discountType: string; discountValue: number } | null, count: number) {
  if (!t) return count > 1 ? `${count} cupons disponíveis` : "Cupom disponível";
  if (t.discountType === "FREE_DELIVERY") return "Cupom de entrega grátis";
  if (t.discountType === "GIFT") return "Cupom com brinde";
  return `Cupom de ${couponShort(t.discountType, t.discountValue)} disponível`;
}

/** Tempo + taxa curtos ("40-50 min", "R$ 4,00" | "Grátis") */
export function deliveryParts(s: {
  deliveryAvailable: boolean;
  deliveryFee: number | null;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
}): { time: string | null; fee: string | null; free: boolean } {
  if (!s.deliveryAvailable) return { time: null, fee: null, free: false };
  const time =
    s.deliveryTimeMin && s.deliveryTimeMax
      ? `${s.deliveryTimeMin}-${s.deliveryTimeMax} min`
      : s.deliveryTimeMin
        ? `${s.deliveryTimeMin} min`
        : null;
  const free = s.deliveryFee === 0;
  const fee = s.deliveryFee == null ? null : free ? "Grátis" : money(s.deliveryFee);
  return { time, fee, free };
}

/** Trilho horizontal com scroll-snap que "sangra" até a borda no celular */
export function Rail({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "stagger no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Preço com promoção (promo em verde negrito + cheio riscado) */
export function Price({ price, promoPrice, className }: { price: number; promoPrice?: number | null; className?: string }) {
  const promo = promoPrice != null && promoPrice < price;
  if (price === 0 && !promo) return <span className={cn("font-semibold text-mint", className)}>Grátis</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", className)}>
      <b className={cn("font-semibold", promo ? "text-mint" : "text-ink")}>{money(promo ? promoPrice : price)}</b>
      {promo && <s className="text-[12px] text-fg-3">{money(price)}</s>}
    </span>
  );
}

/** Selo verde "-22%" (fundo verde, texto branco) */
export function OffPill({ pct, className }: { pct: number; className?: string }) {
  if (pct <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-mint-soft px-1.5 py-px text-[11px] font-semibold leading-[1.35] text-mint",
        className,
      )}
    >
      -{pct}%
    </span>
  );
}
