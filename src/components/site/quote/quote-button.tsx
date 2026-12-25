"use client";

import { ClipboardList } from "lucide-react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { cn } from "@/lib/utils";

/** "Pedir orçamento": abre o formulário (um só, no StoreShell). Tamanho e letra vêm de quem usa. */
export function QuoteButton({ className }: { className?: string }) {
  const { openQuote } = useStorePage();
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={openQuote}
      className={cn(
        "hit relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap sm:gap-2 rounded-full bg-ink font-semibold text-on-ink transition-[transform,background-color] duration-200 hover:bg-ink/90 active:scale-[.97]",
        className,
      )}
    >
      <ClipboardList className="size-4 sm:size-[18px]" aria-hidden /> Pedir orçamento
    </button>
  );
}
