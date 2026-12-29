/* eslint-disable @next/next/no-img-element */
import { BadgePercent, Minus, Plus, Trash2 } from "lucide-react";
import { unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { UNIT, type MeasureUnit } from "@/lib/measure";
import { promoLabel, promoOf, referenceText } from "@/lib/price-type";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { dealTile, type Deal, type DealNames } from "@/lib/deal";
import type { StoreKind } from "@/lib/verticals";
import { dealTag, glue, type DealRole } from "./deal-view";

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

export function OffBadge({ label, className }: { label: string; className?: string }) {
  if (!label) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-mint-soft px-1.5 py-[1px] text-[11px] font-semibold sm:text-[11.5px] tabular-nums text-mint",
        className,
      )}
    >
      {label}
    </span>
  );
}

/** Item da promoção do dia: "Leve 2: R$ 5 OFF". `priced`: o preço ao lado já é o da promoção (dealPrice). `role`, `names` e `ready`: ver dealTag */
export function DealTag({ deal, priced = false, kind, role, names, ready, className }: { deal: Deal | null; priced?: boolean; kind?: StoreKind; role?: DealRole; names?: DealNames; ready?: boolean; className?: string }) {
  if (!deal) return null;
  return (
    <span className={cn("inline-flex w-fit items-center gap-1 rounded-[6px] bg-coral-soft px-1.5 py-[3px] text-[11px] font-semibold leading-[1.15] text-coral-deep sm:text-[12px]", className)}>
      <BadgePercent className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
      {priced ? "Preço de hoje" : glue(dealTag(deal, kind, role, names, ready))}
    </span>
  );
}

/** Promoção sem arte: a oferta faz as vezes da foto, em duas linhas ("Leve 3" + "pague 2") */
export function DealTile({ deal, kind, className }: { deal: Deal; kind?: StoreKind; className?: string }) {
  const { big, small } = dealTile(deal, kind);
  const size = big.length > 10 ? "text-[13px] sm:text-[15.5px]" : big.length > 7 ? "text-[17px] sm:text-[20px]" : big.length > 5 ? "text-[21px] sm:text-[25px]" : "text-[28px] sm:text-[32px]";
  return (
    <span aria-hidden className={cn("grid place-content-center bg-coral text-center text-white", className)}>
      <span className={cn("whitespace-nowrap font-extrabold leading-none tracking-[-0.03em] tabular-nums", size)}>{big}</span>
      <span className="mt-1 text-balance px-1.5 text-[12px] font-semibold leading-[1.25] tracking-[.02em] text-white/85">{glue(small)}</span>
    </span>
  );
}

/** Preço do cardápio (o que shownPrice devolve): promoção em verde + preço cheio riscado + %OFF; por medida e por quantidade, "o kg" e "o meio cento" */
export function PriceTag({
  price,
  promoPrice,
  priceType,
  unit,
  max,
  pack,
  size = "md",
  className,
  badge = true,
}: {
  price: number;
  promoPrice: number | null;
  /** FROM ("a partir de") ou QUOTE (sob orçamento); ausente = preço fechado */
  priceType?: string | null;
  /** por medida: o preço é de 1 unidade dela */
  unit?: MeasureUnit;
  /** por medida com preço por sabor: o mais caro */
  max?: number;
  /** por quantidade: "o meio cento" */
  pack?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  badge?: boolean;
}) {
  const u = unitPrice({ price, promoPrice });
  const promo = promoOf({ price, promoPrice, priceType, max });
  const minor = size === "lg" ? "text-[13px] sm:text-[14px]" : "text-[12px] sm:text-[13px]";
  const main = size === "lg" ? "text-[18px] sm:text-[20px]" : size === "sm" ? "text-[14px]" : "text-[14px] sm:text-[15px]";
  if (priceType === "QUOTE") {
    const about = referenceText({ price, priceType });
    return (
      <span className={cn("font-semibold text-ink", main, className)}>
        Sob orçamento{about && <span className={cn("font-normal text-fg-2", minor)}> · {about}</span>}
      </span>
    );
  }
  const of = unit ? UNIT[unit].price : pack;
  if (u === 0) return <span className={cn("font-semibold text-mint", main, className)}>Grátis</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5", className)}>
      {priceType === "FROM" && <span className={cn("text-fg-2", minor)}>a partir de</span>}
      <b className={cn("font-semibold tabular-nums", promo ? "text-mint" : "text-ink", main)}>
        {money(u)}
        {priceType !== "FROM" && max && max > u ? ` a ${money(max)}` : ""}
      </b>
      {of && <span className={cn("text-fg-2", minor)}>{of}</span>}
      {promo && <s className={cn("tabular-nums text-fg-3", minor)}>{promo.was}</s>}
      {badge && <OffBadge label={promoLabel(promo)} />}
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
  step = 1,
  text,
  label = "Quantidade",
  look = "pill",
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  size?: "sm" | "md";
  /** no mínimo, o botão de menos remove */
  removable?: boolean;
  /** de quanto em quanto muda (item por medida: em milésimos) */
  step?: number;
  /** o que aparece no lugar do número ("2,5 kg") */
  text?: string;
  label?: string;
  /** "box": caixa de borda fina (barra da ficha do item) */
  look?: "pill" | "box";
  className?: string;
}) {
  const box = look === "box";
  const btn = cn(
    "grid place-items-center rounded-full text-ink transition-[transform,background-color,color] duration-200 active:scale-90 disabled:text-fg-3 disabled:active:scale-100",
    // no tamanho pequeno (sacola) o toque ainda pega 44px: ver .hit em globals.css
    size === "sm" ? "hit relative size-8" : box ? "hit relative h-full w-10" : "size-11",
  );
  const atMin = value <= min;
  const icon = size === "sm" ? "size-4" : "size-[18px]";
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex shrink-0 items-center", box ? "h-12 rounded-[14px] border border-line-2" : "rounded-full bg-card shadow-float", className)}
    >
      <button
        type="button"
        className={cn(btn, "hover:bg-hover")}
        onClick={() => onChange(value - step)}
        disabled={!removable && atMin}
        aria-label={atMin && removable ? "Remover item" : "Diminuir"}
      >
        {atMin && removable ? <Trash2 className={icon} /> : <Minus className={icon} strokeWidth={2.4} />}
      </button>
      <output
        aria-live="polite"
        className={cn(
          "text-center font-medium tabular-nums text-ink",
          size === "sm" ? "text-[14px]" : "text-[15px] sm:text-[16px]",
          text ? "min-w-14 whitespace-nowrap px-0.5" : box ? "w-6 @max-[380px]:w-5" : size === "sm" ? "w-6" : "w-8",
        )}
      >
        {text ?? value}
      </output>
      <button
        type="button"
        className={cn(btn, "hover:bg-hover")}
        onClick={() => onChange(value + step)}
        disabled={value + step > max}
        aria-label="Aumentar"
      >
        <Plus className={icon} strokeWidth={2.4} />
      </button>
    </div>
  );
}
