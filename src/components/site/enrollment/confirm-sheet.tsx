"use client";

import { useId } from "react";
import { Loader2 } from "lucide-react";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";

/** Pergunta antes de cancelar um pedido ou desmarcar uma aula */
export function ConfirmSheet({ open, title, text, yes, pending, onYes, onClose }: { open: boolean; title: string; text: string; yes: string; pending: boolean; onYes: () => void; onClose: () => void }) {
  const id = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={id} size="sm" busy={pending}>
      <SheetHeader title={title} titleId={id} onClose={onClose} busy={pending} />
      <div className="grid gap-4 px-4 pb-5 pt-4 sm:px-5">
        <p className="text-[14px] leading-snug text-fg [overflow-wrap:anywhere] sm:text-[15px]">{text}</p>
        <div className="grid gap-2">
          <button type="button" disabled={pending} onClick={onYes} className="press inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink disabled:opacity-60">
            {pending && <Loader2 className="size-[18px] animate-spin" aria-hidden />}
            {yes}
          </button>
          <button type="button" disabled={pending} onClick={onClose} className="press inline-flex min-h-12 w-full items-center justify-center rounded-full bg-sunken px-5 text-[15px] font-semibold text-ink hover:bg-raised disabled:opacity-60">
            Voltar
          </button>
        </div>
      </div>
    </Sheet>
  );
}
