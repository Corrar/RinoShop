"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

const key = "grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-[background-color,transform] hover:bg-raised active:scale-95 disabled:opacity-30 [&_svg]:size-[18px]";

/** Menos, valor e mais. `null` num dos lados = acabou */
export function Stepper({ label, text, less, more, className }: { label: string; text: string; less: (() => void) | null; more: (() => void) | null; className?: string }) {
  return (
    <span role="group" aria-label={label} className={cn("flex shrink-0 items-center gap-1", className)}>
      <button type="button" aria-label={`Menos: ${label}`} disabled={!less} onClick={() => less?.()} className={key}>
        <Minus aria-hidden />
      </button>
      <output aria-live="polite" className={cn("min-w-[62px] text-center font-semibold leading-tight tabular-nums text-ink", text.length > 7 ? "text-[13px]" : "text-[15px]")}>
        {text}
      </output>
      <button type="button" aria-label={`Mais: ${label}`} disabled={!more} onClick={() => more?.()} className={key}>
        <Plus aria-hidden />
      </button>
    </span>
  );
}
