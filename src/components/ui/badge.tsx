import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "coral" | "mint" | "amber" | "lavender" | "pink" | "sky" | "danger" | "solid";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-fg-2",
  coral: "bg-coral/15 text-coral",
  mint: "bg-mint/15 text-mint",
  amber: "bg-amber/15 text-amber",
  lavender: "bg-lavender/15 text-lavender",
  pink: "bg-pink/15 text-pink",
  sky: "bg-sky/15 text-sky",
  danger: "bg-danger/15 text-danger",
  solid: "bg-fg text-ink",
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
