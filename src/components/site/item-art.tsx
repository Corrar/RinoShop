/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import { UploadedImage } from "@/components/ui/uploaded-image";

/**
 * Arte do produto no estilo iFood: foto quando existe; senão a ilustração
 * (emoji) centralizada sobre um quadrado cinza-claro arredondado.
 * O tamanho vem do className (size-*, w-full + aspect-square, h-* …).
 */
export function ItemArt({
  name,
  imageUrl,
  emoji,
  blank,
  className,
  rounded = "rounded-[8px]",
  scale = 0.56,
  dim,
  sizes = "(min-width: 768px) 320px, 50vw",
  priority,
  children,
}: {
  name: string;
  imageUrl?: string | null;
  emoji: string;
  /** no lugar da ilustração, quando não há foto (ver PieceArt) */
  blank?: ReactNode;
  className?: string;
  rounded?: string;
  /** tamanho do emoji em relação ao menor lado */
  scale?: number;
  /** apagada (indisponível / loja fechada) */
  dim?: boolean;
  /** largura da foto na tela, para baixar o arquivo do tamanho certo */
  sizes?: string;
  /** foto do alto da página: carrega na frente */
  priority?: boolean;
  children?: ReactNode;
}) {
  // ilustração: quando não há foto, e também quando a foto não carrega
  const art = blank ? (
    <span role={name ? "img" : undefined} aria-label={name || undefined} className="absolute inset-0 grid place-items-center">
      {blank}
    </span>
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
  );
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden bg-sunken [container-type:size]",
        rounded,
        dim && "[&>img]:opacity-50 [&>img]:grayscale [&>span[role=img]]:opacity-45 [&>span[role=img]]:grayscale",
        className,
      )}
    >
      {imageUrl ? (
        <UploadedImage src={imageUrl} alt={name} sizes={sizes} priority={priority} className="object-cover" fallback={art} />
      ) : (
        art
      )}
      {children}
    </span>
  );
}
