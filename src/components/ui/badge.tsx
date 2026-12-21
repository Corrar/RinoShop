import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "coral" | "mint" | "amber" | "lavender" | "pink" | "sky" | "danger" | "solid";

// texto pequeno (11,5 px): cada tom de texto é escurecido até passar de 4,5:1 sobre o
// próprio fundo suave, no cinza da página e nos cartões (AA)
const tones: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-fg-2",
  coral: "bg-coral-soft text-[#b0301b]",
  mint: "bg-mint-soft text-[#276b43]",
  amber: "bg-amber/15 text-[#865c00]",
  lavender: "bg-lavender/15 text-[#6a3fc4]",
  pink: "bg-pink/15 text-[#a72a56]",
  sky: "bg-sky/15 text-[#1a59b0]",
  danger: "bg-danger/15 text-[#b0261f]",
  solid: "bg-ink text-on-ink",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Pontinho pulsante (status "ao vivo"/aberto) */
export function LiveDot({ color = "var(--color-mint)", className }: { color?: string; className?: string }) {
  return (
    <i
      className={cn("inline-block size-[7px] shrink-0 rounded-full", className)}
      style={{ background: color, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 25%, transparent)` }}
    />
  );
}
