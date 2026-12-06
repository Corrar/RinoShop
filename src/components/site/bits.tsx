import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, Bike, Megaphone, Star } from "lucide-react";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { HighlightPart } from "@/lib/search";

/* Pequenos blocos visuais do app público (todos server-friendly) */

export const ratingText = (v: number) => v.toFixed(1).replace(".", ",");

export function Rating({ value, count, className }: { value: number; count?: number; className?: string }) {
  if (!count) return <span className={cn("text-fg-3", className)}>Sem avaliações</span>;
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <Star className="size-3.5 fill-amber text-amber" />
      <b className="font-semibold text-fg">{ratingText(value)}</b>
      {count != null && <span className="text-fg-3">({count})</span>}
    </span>
  );
}

export function OpenPill({ open, label, className }: { open: boolean; label?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
        open ? "bg-mint/15 text-mint" : "bg-sunken text-fg-3",
        className,
      )}
    >
      <i
        className={cn("size-1.5 rounded-full", open ? "bg-mint animate-pulse-dot" : "bg-fg-3")}
        style={open ? { boxShadow: "0 0 0 3px rgb(18 184 134 / .25)" } : undefined}
      />
      {label ?? (open ? "Aberto" : "Fechado")}
    </span>
  );
}

export function deliveryLabel(s: {
  deliveryAvailable: boolean;
  deliveryFee: number | null;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
}) {
  if (!s.deliveryAvailable) return null;
  const time =
    s.deliveryTimeMin && s.deliveryTimeMax
      ? `${s.deliveryTimeMin}–${s.deliveryTimeMax} min`
      : s.deliveryTimeMin
        ? `${s.deliveryTimeMin} min`
        : null;
  const fee = s.deliveryFee == null ? null : s.deliveryFee === 0 ? "Entrega grátis" : money(s.deliveryFee);
  return [time, fee].filter(Boolean).join(" · ") || "Faz entrega";
}

export function DeliveryInfo({
  store,
  className,
}: {
  store: Parameters<typeof deliveryLabel>[0];
  className?: string;
}) {
  const label = deliveryLabel(store);
  if (!label) return <span className={cn("text-fg-3", className)}>Retirada no local</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <Bike className="size-3.5 text-fg-3" />
      <span className={store.deliveryFee === 0 ? "text-mint" : undefined}>{label}</span>
    </span>
  );
}

export function SponsoredTag({ className, onDark = true }: { className?: string; onDark?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[.1em]",
        onDark ? "bg-black/55 text-white/90 backdrop-blur" : "bg-black/12 text-current",
        className,
      )}
    >
      <Megaphone className="size-3" />
      Patrocinado
    </span>
  );
}

/** Texto com trechos realçados (vindos da busca) */
export function Highlight({ parts, className }: { parts: HighlightPart[]; className?: string }) {
  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded-[4px] bg-amber/20 px-0.5 text-amber">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
}

/** Cabeçalho de seção: eyebrow + título (+ legenda) + link "ver mais" */
export function SectionHeader({
  eyebrow,
  title,
  caption,
  href,
  linkLabel = "Ver mais",
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  caption?: ReactNode;
  href?: string;
  linkLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-3.5 flex items-end justify-between gap-4 sm:mb-4", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1 !text-[10.5px] !text-fg-3">{eyebrow}</div>}
        <h2 className="font-display text-[21px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[25px]">{title}</h2>
        {caption && <p className="mt-1 text-[13px] text-fg-3">{caption}</p>}
      </div>
      {href && (
        <Link
          href={href}
          className="group -mr-2 inline-flex shrink-0 items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[13px] font-semibold text-coral transition-colors hover:bg-coral/10"
        >
          {linkLabel}
          <ChevronRight className="size-4 transition-transform duration-300 ease-spring group-hover:translate-x-0.5" />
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

/** Tempo + taxa curtos para as linhas estilo iFood */
export function deliveryParts(s: {
  deliveryAvailable: boolean;
  deliveryFee: number | null;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
}): { time: string | null; fee: string | null; free: boolean } {
  if (!s.deliveryAvailable) return { time: null, fee: null, free: false };
  const time =
    s.deliveryTimeMin && s.deliveryTimeMax
      ? `${s.deliveryTimeMin}–${s.deliveryTimeMax} min`
      : s.deliveryTimeMin
        ? `${s.deliveryTimeMin} min`
        : null;
  const free = s.deliveryFee === 0;
  const fee = s.deliveryFee == null ? null : free ? "Entrega grátis" : money(s.deliveryFee);
  return { time, fee, free };
}

/** Trilho horizontal com scroll-snap que "sangra" até a borda no celular */
export function Rail({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Preço com promoção */
export function Price({ price, promoPrice, className }: { price: number; promoPrice?: number | null; className?: string }) {
  const promo = promoPrice != null && promoPrice < price;
  if (price === 0 && !promo) return <span className={cn("font-semibold text-mint", className)}>Grátis</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", className)}>
      <b className={cn("font-semibold", promo ? "text-mint" : "text-fg")}>{money(promo ? promoPrice : price)}</b>
      {promo && <s className="text-[12px] text-fg-3">{money(price)}</s>}
    </span>
  );
}
