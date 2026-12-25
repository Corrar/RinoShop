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
    <div className={cn("grid justify-items-center gap-1 px-5 py-7 text-center sm:gap-1.5 sm:px-6 sm:py-10", className)}>
      <div className="relative mb-3 grid size-[84px] place-items-center sm:mb-4 sm:size-[112px]">
        <span aria-hidden className="absolute inset-0 rounded-full bg-sunken" />
        <EmojiArt emoji={emoji} className="relative text-[42px] drop-shadow-[0_8px_10px_rgb(0_0_0/.12)] sm:text-[56px]" />
        <EmojiArt emoji={side[0]} className="absolute -left-2 top-1 rotate-[-14deg] text-[20px] drop-shadow-none sm:text-[26px]" />
        <EmojiArt emoji={side[1]} className="absolute -bottom-1 -right-2 rotate-[12deg] text-[23px] drop-shadow-none sm:text-[30px]" />
      </div>
      <p className="text-[16px] font-semibold text-ink sm:text-[18px]">{title}</p>
      {description && <p className="max-w-sm text-[13px] leading-relaxed text-fg-2 sm:text-[14px]">{description}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2 sm:mt-4">{action}</div>}
    </div>
  );
}

/** Botões dos estados vazios: light = contorno com texto vermelho; coral = vermelho cheio */
export const pillButton = (tone: "light" | "coral" | "ghost" = "light") =>
  cn(
    "hit relative inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] px-4 text-[13.5px] font-semibold transition-[filter,background-color] duration-200 active:scale-[.98] sm:h-11 sm:px-5 sm:text-[14px]",
    tone === "light" && "bg-card shadow-float text-coral hover:bg-sunken",
    tone === "coral" && "bg-coral text-white hover:brightness-95",
    tone === "ghost" && "text-fg-2 hover:bg-sunken hover:text-fg",
  );
