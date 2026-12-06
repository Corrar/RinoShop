/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Miniatura de produto estilo app de delivery: foto quando existe; senão,
 * ilustração (emoji colorido) sobre um gradiente suave da cor informada.
 */
export function ProductThumb({
  name,
  imageUrl,
  emoji,
  color = "#EE5641",
  className,
  rounded = "rounded-2xl",
}: {
  name: string;
  imageUrl?: string | null;
  emoji: string;
  color?: string;
  className?: string;
  rounded?: string;
}) {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={name}
        loading="lazy"
        className={cn("aspect-square shrink-0 object-cover ring-[.5px] ring-line-2", rounded, className)}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "relative grid aspect-square shrink-0 place-items-center overflow-hidden ring-[.5px] ring-white/10 [container-type:inline-size]",
        rounded,
        className,
      )}
      style={{
        background: `radial-gradient(90% 90% at 30% 20%, color-mix(in srgb, ${color} 55%, #fff) 0%, color-mix(in srgb, ${color} 70%, #141413) 75%)`,
      }}
    >
      <span
        aria-hidden
        className="select-none leading-none drop-shadow-[0_6px_10px_rgb(0_0_0/.35)]"
        style={{ fontSize: "52cqi" }}
      >
        {emoji}
      </span>
    </span>
  );
}

/** Emoji grande decorativo (capas, banners, categorias) */
export function EmojiArt({ emoji, className, style }: { emoji: string; className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      className={cn("pointer-events-none select-none leading-none drop-shadow-[0_14px_22px_rgb(0_0_0/.35)]", className)}
      style={style}
    >
      {emoji}
    </span>
  );
}
