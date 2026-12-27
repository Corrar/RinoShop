"use client";

import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";

/** Janela que sobe de baixo no celular e fica no meio no computador. Voltar do celular, Esc e tocar fora fecham */
export function CourierSheet({ title, text, onClose, busy = false, footer, children, wide }: { title: string; text?: ReactNode; onClose: () => void; busy?: boolean; footer?: ReactNode; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const id = useId();
  useModal(box, onClose, busy);
  useBackToClose(true, onClose, { busy, links: { box, visit: (to) => router.replace(to) } });
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={() => !busy && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-bg shadow-2xl outline-none sm:rounded-[28px] ${wide ? "max-w-[640px]" : "max-w-[480px]"}`}
      >
        <header className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={id} className="text-[19px] font-semibold leading-tight tracking-[-0.02em] text-ink">
              {title}
            </h2>
            {text && <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{text}</p>}
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="hit relative -mr-1 -mt-1 grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised">
            <X className="size-[18px]" />
          </button>
        </header>
        {/* o texto do contrato não tem nada para focar: sem isto, o teclado não rola a janela */}
        <div tabIndex={0} role="region" aria-labelledby={id} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 focus-visible:-outline-offset-2">{children}</div>
        {footer && <div className="grid gap-2 border-t border-line bg-bg px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
