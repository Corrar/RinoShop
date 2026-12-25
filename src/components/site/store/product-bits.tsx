/* eslint-disable @next/next/no-img-element */
import { Minus, Plus, Trash2 } from "lucide-react";
import { discountPercent, unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import { UploadedImage } from "@/components/ui/uploaded-image";

/* Peças visuais do cardápio (sem estado; servem a server e client components) */

/** Arte grande do produto (foto ou ilustração sobre cinza-claro, como no iFood) */
export function ProductArt({
  name,
  imageUrl,
  emoji,
  className,
  emojiScale = 0.62,
  fit = "cover",
  children,
}: {
  name: string;
  imageUrl?: string | null;
  emoji: string;
  /** mantido por compatibilidade (o fundo agora é neutro) */
  color?: string;
  className?: string;
  /** tamanho do emoji em relação à altura do contêiner */
  emojiScale?: number;
  /** "contain": a foto aparece inteira, com a própria foto borrada completando as laterais */
  fit?: "cover" | "contain";
  children?: React.ReactNode;
}) {
  // ilustração: quando não há foto, e também quando a foto não carrega
  const art = (
    <span role="img" aria-label={name} className="absolute inset-0 grid place-items-center">
      <span
        aria-hidden
        className="select-none leading-none drop-shadow-[0_8px_10px_rgb(0_0_0/.16)]"
        style={{ fontSize: `min(${emojiScale * 100}cqh, 70cqi, 168px)` }}
      >
        <Emoji char={emoji} />
      </span>
    </span>
  );
  return (
    <div className={cn("relative overflow-hidden bg-sunken [container-type:size]", className)}>
      {imageUrl && fit === "contain" ? (
        <>
          <UploadedImage src={imageUrl} alt="" sizes="(min-width: 768px) 320px, 50vw" className="scale-110 object-cover blur-2xl opacity-70" fallback={art} />
          <UploadedImage src={imageUrl} alt={name} sizes="(min-width: 768px) 480px, 100vw" className="object-contain" fallback={null} />
        </>
      ) : imageUrl ? (
        <UploadedImage src={imageUrl} alt={name} sizes="(min-width: 768px) 320px, 50vw" className="object-cover" fallback={art} />
      ) : (
        art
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
        "inline-flex items-center rounded-full bg-mint-soft px-1.5 py-[1px] text-[11px] font-semibold sm:text-[11.5px] tabular-nums text-mint",
        className,
      )}
    >
      -{percent}%
    </span>
  );
}

/** Preço do cardápio: promoção em verde + preço cheio riscado + %OFF */
export function PriceTag({
  price,
  promoPrice,
  priceType,
  size = "md",
  className,
  badge = true,
}: {
  price: number;
  promoPrice: number | null;
  /** FROM ("a partir de") ou QUOTE (sob orçamento); ausente = preço fechado */
  priceType?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
  badge?: boolean;
}) {
  const u = unitPrice({ price, promoPrice });
  const off = discountPercent({ price, promoPrice });
  const minor = size === "lg" ? "text-[13px] sm:text-[14px]" : "text-[12px] sm:text-[13px]";
  const main = size === "lg" ? "text-[18px] sm:text-[20px]" : size === "sm" ? "text-[14px]" : "text-[14px] sm:text-[15px]";
  if (priceType === "QUOTE") return <span className={cn("font-semibold text-ink", main, className)}>Sob orçamento</span>;
  if (u === 0) return <span className={cn("font-semibold text-mint", main, className)}>Grátis</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5", className)}>
      {priceType === "FROM" && <span className={cn("text-fg-2", minor)}>a partir de</span>}
      <b className={cn("font-semibold tabular-nums", off ? "text-mint" : "text-ink", main)}>{money(u)}</b>
      {off > 0 && <s className={cn("tabular-nums text-fg-3", minor)}>{money(price)}</s>}
      {badge && <OffBadge percent={off} />}
    </span>
  );
}

/** − 1 + em vermelho (o "−" vira lixeira quando remover é a próxima ação) */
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
    "grid place-items-center rounded-full text-ink transition-[transform,background-color,color] duration-200 active:scale-90 disabled:text-fg-3 disabled:active:scale-100",
    // no tamanho pequeno (sacola) o toque ainda pega 44px: ver .hit em globals.css
    size === "sm" ? "hit relative size-8" : "size-11",
  );
  const atMin = value <= (removable ? 1 : min);
  const icon = size === "sm" ? "size-4" : "size-[18px]";
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex shrink-0 items-center rounded-full bg-card shadow-float", className)}
    >
      <button
        type="button"
        className={cn(btn, "hover:bg-hover")}
        onClick={() => onChange(value - 1)}
        disabled={!removable && value <= min}
        aria-label={atMin && removable ? "Remover item" : "Diminuir"}
      >
        {atMin && removable ? <Trash2 className={icon} /> : <Minus className={icon} strokeWidth={2.4} />}
      </button>
      <output
        aria-live="polite"
        className={cn("text-center font-medium tabular-nums text-ink", size === "sm" ? "w-6 text-[14px]" : "w-8 text-[15px] sm:text-[16px]")}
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
        <Plus className={icon} strokeWidth={2.4} />
      </button>
    </div>
  );
}
