/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";

/**
 * Arte do produto no estilo iFood: foto quando existe; senão a ilustração
 * (emoji) centralizada sobre um quadrado cinza-claro arredondado.
 * O tamanho vem do className (size-*, w-full + aspect-square, h-* …).
 */
export function ItemArt({
  name,
  imageUrl,
  emoji,
  className,
  rounded = "rounded-[8px]",
  scale = 0.56,
  dim,
  children,
}: {
  name: string;
  imageUrl?: string | null;
  emoji: string;
  className?: string;
  rounded?: string;
  /** tamanho do emoji em relação ao menor lado */
  scale?: number;
  /** apagada (indisponível / loja fechada) */
  dim?: boolean;
  children?: ReactNode;
}) {
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden bg-[var(--art-bg,var(--color-sunken))] [container-type:size]",
        rounded,
        dim && "[&>img]:opacity-50 [&>img]:grayscale [&>span[role=img]]:opacity-45 [&>span[role=img]]:grayscale",
        className,
      )}
    >
      {imageUrl ? (
        <img src={imageUrl} alt={name} loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span role="img" aria-label={name} className="absolute inset-0 grid place-items-center">
          <span
            aria-hidden
            className="select-none leading-none drop-shadow-[0_6px_8px_rgb(0_0_0/.14)]"
            style={{ fontSize: `${Math.round(scale * 100)}cqmin` }}
          >
            <Emoji char={emoji} />
          </span>
        </span>
      )}
      {children}
    </span>
  );
}
