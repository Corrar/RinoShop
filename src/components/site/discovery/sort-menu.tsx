"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { cn } from "@/lib/utils";
import { chip } from "../bits";

export type SortLink = { value: string; label: string; hint?: string; href: string; active: boolean };

/**
 * Chip "Ordenar": popover no desktop e folha inferior no celular (o Voltar do Android fecha a folha).
 * As opções são links (filtragem no servidor via searchParams).
 */
export function SortMenu({ options, className }: { options: SortLink[]; className?: string }) {
  const [open, setOpen] = useState<"menu" | "sheet" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = () => setOpen(null);
  const current = options.find((o) => o.active);
  const custom = Boolean(current && current.value !== "relevancia");

  // popover: toque fora e Esc (na folha, quem cuida disso é o Sheet)
  useEffect(() => {
    if (open !== "menu") return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const list = (
    <ul role="listbox" aria-label="Ordenar por" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
      {options.map((o) => (
        <li key={o.value}>
          <Link
            href={o.href}
            scroll={false}
            role="option"
            aria-selected={o.active}
            onClick={close}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-[12px] px-3 py-2 transition-colors hover:bg-hover md:min-h-0 md:py-3",
            )}
          >
            <span
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]",
                o.active ? "border-ink bg-ink text-on-ink" : "border-line-2",
              )}
            >
              {o.active && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span className="grid min-w-0 leading-tight">
              <span className={cn("text-[14px] md:text-[15px]", o.active ? "font-medium text-ink" : "text-fg")}>{o.label}</span>
              {o.hint && <span className="truncate text-[12px] text-fg-3">{o.hint}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div ref={ref} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        onClick={() => setOpen(open ? null : window.matchMedia("(min-width: 768px)").matches ? "menu" : "sheet")}
        aria-haspopup="listbox"
        aria-expanded={open !== null}
        className={cn(
          chip(custom || open !== null),
          "pl-3 pr-2 sm:pl-3.5 sm:pr-2.5",
        )}
      >
        {custom ? current!.label : "Ordenar"}
        <ChevronDown className={cn("size-3.5 transition-transform sm:size-4", open && "rotate-180")} strokeWidth={2} />
      </button>

      {open === "menu" && (
        <div className="absolute left-0 top-full z-50 mt-2 hidden w-[330px] rounded-[20px] bg-card p-2 shadow-pop animate-fade-up [animation-duration:.22s] md:block">
          <div className="px-3 pb-1 pt-2 text-[13px] font-medium text-fg-2">Ordenar por</div>
          {list}
        </div>
      )}
      <Sheet open={open === "sheet"} onClose={close} labelledBy={titleId} size="sm">
        <SheetHeader title="Ordenar por" titleId={titleId} onClose={close} />
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-4 pt-2">{list}</div>
      </Sheet>
    </div>
  );
}
