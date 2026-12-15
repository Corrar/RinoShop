"use client";

import { History } from "lucide-react";

/** Aviso de rascunho recuperado (com a opção de voltar ao que estava salvo) */
export function DraftNotice({ show, onDiscard, label = "Recuperamos o que você estava preenchendo." }: { show: boolean; onDiscard: () => void; label?: string }) {
  if (!show) return null;
  return (
    <div role="status" className="flex items-center gap-3 rounded-[18px] bg-card px-4 py-3 shadow-float">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-[#2e7d4f]">
        <History className="size-[18px]" aria-hidden />
      </span>
      <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-ink">
        {label} <span className="text-fg-2">Confira e salve.</span>
      </p>
      <button type="button" onClick={onDiscard} className="inline-flex h-9 shrink-0 items-center rounded-full px-3 text-[13px] font-semibold text-fg-2 hover:bg-hover hover:text-ink">
        Descartar
      </button>
    </div>
  );
}
