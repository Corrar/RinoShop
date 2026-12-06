/* eslint-disable @next/next/no-img-element */
import { Minus, Plus, Trash2 } from "lucide-react";
import { discountPercent, unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { EmojiArt } from "@/components/brand/illustration";
import { cn } from "@/lib/utils";

/* Peças visuais do cardápio (sem estado; servem a server e client components) */

/** Arte grande do produto (foto ou ilustração) que preenche o contêiner */
export function ProductArt({
  name,
  imageUrl,
  emoji,
  color,
  className,
  emojiScale = 0.62,
  children,
}: {
  name: string;
  imageUrl?: string | null;
  emoji: string;
  color: string;
  className?: string;
  /** tamanho do emoji em relação à altura do contêiner */
  emojiScale?: number;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn("relative overflow-hidden [container-type:size]", className)}
      style={
        imageUrl
          ? undefined
          : {
              background: `radial-gradient(90% 110% at 28% 18%, color-mix(in srgb, ${color} 58%, #fff) 0%, color-mix(in srgb, ${color} 72%, #141413) 78%)`,
            }
      }
    >
      {imageUrl ? (
        <img src={imageUrl} alt={name} loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : (
        <>
          <i
            aria-hidden
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage: "radial-gradient(rgb(255 255 255 / .5) 1px, transparent 1.4px)",
              backgroundSize: "16px 16px",
              maskImage: "linear-gradient(140deg, #000 10%, transparent 65%)",
            }}
          />
          <span role="img" aria-label={name} className="absolute inset-0 grid place-items-center">
            <EmojiArt emoji={emoji} className="-rotate-6" style={{ fontSize: `min(${emojiScale * 100}cqh, 70cqi, 168px)` }} />
          </span>
        </>
      )}
      {children}
    </div>
  );
}

export function OffBadge({ percent, className }: { percent: number; className?: string }) {
  if (percent <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-mint px-1.5 py-[1px] font-mono text-[10.5px] font-bold tracking-tight text-[#04261b]",
        className,
      )}
    >
      -{percent}%
    </span>
  );
}

/** Preço do cardápio: promoção em mint + preço cheio riscado + %OFF */
export function PriceTag({
  price,
  promoPrice,
  size = "md",
  className,
  badge = true,
}: {
  price: number;
  promoPrice: number | null;
  size?: "sm" | "md" | "lg";
  className?: string;
  badge?: boolean;
}) {
  const u = unitPrice({ price, promoPrice });
  const off = discountPercent({ price, promoPrice });
  const main = size === "lg" ? "text-[22px]" : size === "sm" ? "text-[14px]" : "text-[15px]";
  if (u === 0)
    return <span className={cn("font-semibold text-mint", main, className)}>Grátis</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5", className)}>
      <b className={cn("font-semibold tabular-nums tracking-[-0.01em]", off ? "text-mint" : "text-fg", main)}>{money(u)}</b>
      {off > 0 && <s className={cn("tabular-nums text-fg-3", size === "lg" ? "text-[14px]" : "text-[12.5px]")}>{money(price)}</s>}
      {badge && <OffBadge percent={off} />}
    </span>
  );
}

/** − 1 + (o "−" vira lixeira quando remover é a próxima ação) */
export function QtyStepper({
  value,
  onChange,
  min = 1,
  max = 99,
  size = "md",
  removable = false,
  label = "Quantidade",
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  size?: "sm" | "md";
  /** em 1, o botão de menos remove (min passa a ser 0) */
  removable?: boolean;
  label?: string;
  className?: string;
}) {
  const btn = cn(
    "grid place-items-center rounded-full text-fg transition-[transform,background-color,color] duration-200 ease-spring active:scale-90 disabled:opacity-35 disabled:active:scale-100",
    size === "sm" ? "size-8" : "size-11",
  );
  const atMin = value <= (removable ? 1 : min);
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border-[.5px] border-line-2 bg-sunken p-0.5",
        className,
      )}
    >
      <button
        type="button"
        className={cn(btn, atMin && removable ? "text-coral hover:bg-coral/10" : "hover:bg-hover")}
        onClick={() => onChange(value - 1)}
        disabled={!removable && value <= min}
        aria-label={atMin && removable ? "Remover item" : "Diminuir"}
      >
        {atMin && removable ? <Trash2 className={size === "sm" ? "size-3.5" : "size-4"} /> : <Minus className={size === "sm" ? "size-3.5" : "size-4"} />}
      </button>
      <output
        aria-live="polite"
        className={cn("text-center font-semibold tabular-nums", size === "sm" ? "w-6 text-[13.5px]" : "w-8 text-[16px]")}
      >
        {value}
      </output>
      <button
        type="button"
        className={cn(btn, "hover:bg-hover")}
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="Aumentar"
      >
        <Plus className={size === "sm" ? "size-3.5" : "size-4"} />
      </button>
    </div>
  );
}
