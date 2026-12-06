"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownUp, Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type SortLink = { value: string; label: string; hint?: string; href: string; active: boolean };

/**
 * Chip "Ordenar": popover no desktop e folha inferior no celular.
 * As opções são links (filtragem no servidor via searchParams).
 */
export function SortMenu({ options, className }: { options: SortLink[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.active);
  const custom = Boolean(current && current.value !== "relevancia");

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !sheetRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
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
    <ul role="listbox" aria-label="Ordenar por" className="grid gap-0.5">
      {options.map((o) => (
        <li key={o.value}>
          <Link
            href={o.href}
            scroll={false}
            role="option"
            aria-selected={o.active}
            onClick={() => setOpen(false)}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-hover",
              o.active && "bg-raised",
            )}
          >
            <span
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]",
                o.active ? "border-coral bg-coral text-white" : "border-fg-3/60",
              )}
            >
              {o.active && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span className="grid min-w-0 leading-tight">
              <span className="text-[14px] font-medium">{o.label}</span>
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
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-[background-color,color,transform] duration-200 active:scale-[.96] motion-reduce:active:scale-100",
          custom
            ? "border-transparent bg-fg text-ink"
            : "border-line-2 bg-card text-fg-2 hover:bg-raised hover:text-fg",
        )}
      >
        <ArrowDownUp className="size-3.5" />
        {custom ? current!.label : "Ordenar"}
        <ChevronDown className={cn("size-3.5 opacity-70 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <>
          {/* desktop: popover */}
          <div className="absolute left-0 top-full z-50 mt-2 hidden w-[330px] rounded-[22px] border-[.5px] border-line-2 bg-card p-2 shadow-pop animate-fade-up [animation-duration:.22s] md:block">
            <div className="eyebrow px-3 pb-1.5 pt-2 !text-[10.5px] !text-fg-3">Ordenar por</div>
            {list}
          </div>
          {/* celular: folha inferior (portal: a barra com backdrop-filter prenderia o "fixed") */}
          {createPortal(
            <div ref={sheetRef} className="fixed inset-0 z-[60] md:hidden" onClick={() => setOpen(false)}>
              <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 rounded-t-[28px] border-t-[.5px] border-line-2 bg-card px-3 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3 shadow-pop animate-fade-up [animation-duration:.28s]"
              >
                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-line-2" />
                <div className="flex items-center justify-between px-3 pb-2">
                  <b className="font-display text-[19px] font-bold tracking-[-0.03em]">Ordenar por</b>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="grid size-9 place-items-center rounded-full bg-sunken text-fg-2"
                    aria-label="Fechar"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                {list}
              </div>
            </div>,
            document.body,
          )}
        </>
      )}
    </div>
  );
}
