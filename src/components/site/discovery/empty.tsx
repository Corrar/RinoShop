import type { ReactNode } from "react";
import { EmojiArt } from "@/components/brand/illustration";
import { cn } from "@/lib/utils";

/** Estado vazio ilustrado (composição de emojis sobre um "prato" colorido) */
export function IllustratedEmpty({
  emoji,
  side = ["✨", "🔎"],
  color = "#EE5641",
  title,
  description,
  action,
  className,
}: {
  emoji: string;
  side?: [string, string];
  color?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid justify-items-center gap-2 px-6 py-10 text-center", className)}>
      <div className="relative mb-3 grid size-[132px] place-items-center">
        <span
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{
            background: `radial-gradient(100% 100% at 30% 20%, color-mix(in srgb, ${color} 45%, #fff) 0%, color-mix(in srgb, ${color} 60%, #141413) 80%)`,
            boxShadow: `0 30px 60px -30px ${color}`,
          }}
        />
        <EmojiArt emoji={emoji} className="relative text-[68px]" />
        <EmojiArt emoji={side[0]} className="absolute -left-3 top-2 rotate-[-14deg] text-[30px]" />
        <EmojiArt emoji={side[1]} className="absolute -bottom-1 -right-3 rotate-[12deg] text-[36px]" />
      </div>
      <p className="font-display text-[21px] font-bold tracking-[-0.035em]">{title}</p>
      {description && <p className="max-w-sm text-[14px] leading-relaxed text-fg-3">{description}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export const pillButton = (tone: "light" | "coral" | "ghost" = "light") =>
  cn(
    "inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-[14px] font-semibold transition-transform duration-200 ease-spring hover:-translate-y-px active:scale-[.97]",
    tone === "light" && "bg-fg text-ink shadow-key",
    tone === "coral" && "bg-coral text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3)]",
    tone === "ghost" && "border-[.5px] border-line-2 bg-card text-fg-2 hover:text-fg",
  );
