"use client";

import { useId, useState, type ReactNode } from "react";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { inkButton, textButton } from "./ui";

/** "Entenda": a explicação comprida fica numa janela, e a tela continua curta */
export function Learn({ title, label = "Entenda", className, children }: { title: string; label?: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={className ?? textButton}>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} labelledBy={id} size="sm" className="vd-janela">
        <SheetHeader title={title} titleId={id} onClose={() => setOpen(false)} />
        <div className="grid min-h-0 gap-3 overflow-y-auto px-4 py-4 text-[14px] leading-relaxed text-fg sm:px-5">{children}</div>
        <div className="px-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:px-5">
          <button type="button" onClick={() => setOpen(false)} className={`${inkButton} w-full`}>
            Entendi
          </button>
        </div>
      </Sheet>
    </>
  );
}
