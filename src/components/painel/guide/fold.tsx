"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";

/** Cartão recolhido: uma linha com o título e o que tem dentro; o toque abre. A caixa de escrever fica com a primeira tela */
export function Fold({ icon: Icon, tone, title, hint, children }: { icon: LucideIcon; tone: string; title: string; hint: ReactNode; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className={cn(SURFACE, "min-w-0 overflow-hidden")} aria-labelledby={`${id}-t`}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={`${id}-c`} data-fold onClick={() => setOpen(!open)} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left sm:px-5">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone)} aria-hidden>
            <Icon className="size-[18px]" strokeWidth={2.1} />
          </span>
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span id={`${id}-t`} className="block text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink">
              {title}
            </span>
            <span className={cn("mt-0.5 line-clamp-1 text-[14px] leading-snug text-fg-2", open && "hidden")}>{hint}</span>
          </span>
          <ChevronDown className={cn("size-[18px] shrink-0 text-fg-3 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
      </h2>
      <div id={`${id}-c`} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
