"use client";

import { History } from "lucide-react";

/** Aviso de rascunho recuperado (com a opção de voltar ao que estava salvo) */
export function DraftNotice({
  show,
  onDiscard,
  title = "Rascunho recuperado",
  label = "Confira e salve.",
}: {
  show: boolean;
  onDiscard: () => void;
  title?: string;
  label?: string;
}) {
  if (!show) return null;
  return (
    <div role="status" className="flex animate-fade-up items-center gap-3 rounded-[20px] bg-card py-3 pl-3 pr-3 shadow-float">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
        <History className="size-[18px]" strokeWidth={2.4} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold leading-tight text-ink">{title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{label}</p>
      </div>
      <button
        type="button"
        onClick={onDiscard}
        className="inline-flex h-11 shrink-0 items-center rounded-full bg-sunken px-3.5 text-[13px] font-semibold text-ink transition-[transform,background-color] duration-200 ease-spring hover:bg-hover active:scale-[.96]"
      >
        Descartar
      </button>
    </div>
  );
}
