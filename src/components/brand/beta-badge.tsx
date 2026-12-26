"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { betaPill } from "./logo";

/**
 * "Beta" que explica o que é: toque abre um balão curto. Usado no topo do celular,
 * onde o logo não aparece.
 */
export function BetaBadge({ className, align = "left" }: { className?: string; /** lado em que o balão encosta no selo */ align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className={className ?? "relative"}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        aria-label="Versão beta: o que isso quer dizer"
        className={cn(betaPill, "relative h-[22px] px-2.5 text-[10.5px] transition-transform before:absolute before:-inset-1.5 before:content-[''] active:scale-95")}
      >
        Beta
      </button>
      {open && (
        <div
          id={id}
          role="note"
          className={cn(
            "hood-pop absolute top-full z-50 mt-2 w-[250px] rounded-[18px] bg-card p-4 text-left text-[13px] leading-snug text-fg-2 shadow-float",
            align === "right" ? "-right-12" : "left-0",
          )}
        >
          <b className="block text-[14px] font-semibold text-ink">O Vitraa está em versão beta</b>
          <span className="mt-1 block">
            Estamos começando com as primeiras lojas da Região e ajustando o app a cada semana. Pode aparecer algo fora do lugar: se
            notar, conte pra gente.
          </span>
        </div>
      )}
    </div>
  );
}
