"use client";

import { useRef } from "react";
import { createPortal } from "react-dom";
import { Pause, X } from "lucide-react";
import { useModal } from "@/components/ui/use-modal";
import { PAUSE_OPTIONS } from "@/lib/order-pause";

/**
 * Pausar os pedidos pelo app: por quanto tempo? Com hora marcada, a loja volta a receber
 * sozinha (ninguém precisa lembrar de retomar). "Até eu retomar" é a pausa de antes.
 */
export function PauseDialog({ onClose, onPick }: { onClose: () => void; onPick: (minutes: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useModal(box, onClose);
  // no corpo da página: o conteúdo do painel cria camadas próprias e a barra de abas ficaria por cima
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" aria-label="Fechar" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pausa-titulo"
        tabIndex={-1}
        className="relative w-full max-w-[440px] rounded-t-[28px] bg-bg px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5 outline-none sm:rounded-[28px] sm:pb-5"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="pausa-titulo" className="text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">
              Pausar pedidos por quanto tempo?
            </h2>
            <p className="mt-1 text-[14px] leading-snug text-fg-2">Os clientes veem o aviso na sua loja e podem montar a sacola para enviar depois.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float">
            <X className="size-5" />
          </button>
        </div>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">
          {PAUSE_OPTIONS.map((o) => (
            <li key={o.label}>
              <button
                type="button"
                onClick={() => onPick(o.minutes)}
                className="flex min-h-[54px] w-full items-center gap-3 px-4 text-left text-[15.5px] font-semibold text-ink transition-colors hover:bg-hover active:bg-hover"
              >
                <Pause className="size-4 shrink-0 text-fg-3" aria-hidden />
                <span className="flex-1">{o.label}</span>
                {o.minutes && <span className="text-[13px] font-medium text-fg-3">volta sozinha</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
