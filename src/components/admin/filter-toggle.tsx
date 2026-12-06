"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Botão "Filtros" do celular: abre/fecha os campos secundários do formulário
 * (marcados com `filterItem`). No desktop (lg) os campos ficam sempre visíveis
 * e o botão some. O formulário precisa da classe `group/f`.
 */
export function FilterToggle({ count = 0, className }: { count?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (form) form.dataset.open = String(open);
  }, [open]);
  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-full border px-4 text-[14px] font-medium transition-colors lg:hidden",
        open || count > 0 ? "border-coral bg-coral-soft text-coral" : "border-line-2 bg-white text-fg",
        className,
      )}
    >
      <SlidersHorizontal className="size-4" />
      Filtros
      {count > 0 && (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-coral px-1 text-[11px] font-bold text-white">{count}</span>
      )}
      <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
    </button>
  );
}
