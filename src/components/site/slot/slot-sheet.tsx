"use client";

import { useId, type ReactNode } from "react";
import { X } from "lucide-react";
import { Sheet } from "@/components/site/store/sheet";
import { cn } from "@/lib/utils";

/** Folha de vidro do horário marcado: sobe de baixo no celular e fica no meio no computador */
export function SlotSheet({ open, onClose, title, text, busy, wide = false, children }: { open: boolean; onClose: () => void; title: string; text?: ReactNode; busy: boolean; /** computador: espaço para o calendário ao lado dos horários */ wide?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={id} busy={busy} className={cn("!rounded-t-[28px] !bg-bg sm:!max-w-[480px] sm:!rounded-[28px]", wide && "lg:!max-w-[760px]")}>
      <header className="flex shrink-0 items-start gap-3 px-4 pb-3 pt-6 sm:pt-5">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-[19px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[21px]">
            {title}
          </h2>
          {text && <p className="mt-1 text-[13px] leading-snug text-fg-2 sm:text-[13.5px]">{text}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Fechar"
          className="glass z-30 -mr-0.5 -mt-1.5 grid size-11 shrink-0 place-items-center rounded-full text-ink transition-transform active:scale-95 disabled:opacity-45"
        >
          <X className="size-[18px]" />
        </button>
      </header>
      {children}
    </Sheet>
  );
}
