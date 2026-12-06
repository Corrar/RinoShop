import type { ReactNode } from "react";
import { EmojiArt } from "@/components/brand/illustration";
import { cn } from "@/lib/utils";

/** Estado vazio ilustrado (emoji sobre um círculo cinza-claro, como no iFood) */
export function IllustratedEmpty({
  emoji,
  side = ["✨", "🔎"],
  title,
  description,
  action,
  className,
}: {
  emoji: string;
  side?: [string, string];
  /** mantido por compatibilidade (o fundo agora é neutro) */
  color?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid justify-items-center gap-1.5 px-6 py-10 text-center", className)}>
      <div className="relative mb-4 grid size-[112px] place-items-center">
        <span aria-hidden className="absolute inset-0 rounded-full bg-sunken" />
        <EmojiArt emoji={emoji} className="relative text-[56px] drop-shadow-[0_8px_10px_rgb(0_0_0/.12)]" />
        <EmojiArt emoji={side[0]} className="absolute -left-2 top-1 rotate-[-14deg] text-[26px] drop-shadow-none" />
        <EmojiArt emoji={side[1]} className="absolute -bottom-1 -right-2 rotate-[12deg] text-[30px] drop-shadow-none" />
      </div>
      <p className="text-[18px] font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-[14px] leading-relaxed text-fg-2">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Botões dos estados vazios: light = contorno com texto vermelho; coral = vermelho cheio */
export const pillButton = (tone: "light" | "coral" | "ghost" = "light") =>
  cn(
    "inline-flex h-11 items-center justify-center gap-1.5 rounded-[8px] px-5 text-[14px] font-semibold transition-[filter,background-color] duration-200 active:scale-[.98]",
    tone === "light" && "border border-line-2 bg-card text-coral hover:bg-sunken",
    tone === "coral" && "bg-coral text-white hover:brightness-95",
    tone === "ghost" && "text-fg-2 hover:bg-sunken hover:text-fg",
  );
