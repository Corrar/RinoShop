"use client";

import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { useVisibleViewport } from "@/components/site/use-visible-viewport";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { cn } from "@/lib/utils";

/* Janelas da página Adicionais: folha embaixo no celular, cartão no meio da tela no computador */

// vd-*: só têm efeito dentro do Vitraa Entrega (globals.css)
export const dark =
  "vd-tinta inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-35 [&_svg]:size-[18px]";
export const line =
  "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full border-[1.5px] border-ink px-5 text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-sunken/60 active:scale-[.98] disabled:opacity-35 [&_svg]:size-[18px]";

export function Window({ title, note, onClose, busy = false, tall = false, footer, children }: { title: string; note?: ReactNode; onClose: () => void; busy?: boolean; /** altura fixa: a janela não encolhe enquanto a busca filtra */ tall?: boolean; footer?: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useModal(box, onClose, busy);
  useBackToClose(true, onClose, { busy });
  // teclado do celular aberto: a folha sobe junto
  const visible = useVisibleViewport(true);
  const close = () => void (busy || onClose());
  // no corpo da página: o conteúdo do painel cria camadas próprias e a barra de abas ficaria por cima
  return createPortal(
    <div style={visible} className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" aria-label="Fechar" tabIndex={-1} onClick={close} className="absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0" />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={cn(
          "vd-janela relative flex max-h-[min(90dvh,100%)] overflow-hidden w-full max-w-[520px] flex-col rounded-t-[28px] bg-bg outline-none transition-[translate,opacity] duration-300 ease-soft motion-reduce:transition-none starting:translate-y-10 starting:opacity-0 sm:rounded-[28px]",
          // no escuro a janela quase some no fundo
          "[[data-theme=dark]_&]:border [[data-theme=dark]_&]:border-line-2 max-sm:[[data-theme=dark]_&]:border-b-0",
          tall && "h-[90dvh] sm:h-[720px]",
        )}
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={id} className="text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
              {title}
            </h2>
            {note && <p className="mt-1 text-[14px] leading-snug text-fg-2">{note}</p>}
          </div>
          <button type="button" onClick={close} disabled={busy} aria-label="Fechar" className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float disabled:opacity-40">
            <X className="size-5" />
          </button>
        </div>
        <div className={cn("grid min-h-0 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-4 pt-1", footer ? "pb-4" : "pb-[max(20px,env(safe-area-inset-bottom))]")}>{children}</div>
        {footer && <div className="flex items-center gap-2 border-t border-line px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Pergunta antes de gravar. `text` costuma ser a do servidor (code CONFIRM): item que sai de venda, ou que passa a custar R$ 0,00 */
export function AskWindow({ title, text, yes, onAnswer }: { title?: string; text: string; yes: string; onAnswer: (yes: boolean) => void }) {
  return (
    <Window title={title ?? (/ser pedidos?/.test(text) ? "Tirar os itens de venda?" : "Deixar de graça?")} note={text} onClose={() => onAnswer(false)}>
      <div className="grid gap-2.5">
        <button type="button" onClick={() => onAnswer(true)} className={dark}>
          {yes}
        </button>
        <button type="button" onClick={() => onAnswer(false)} className={line}>
          Cancelar
        </button>
      </div>
    </Window>
  );
}

/** Lista de botões grandes ("o que você quer fazer?") */
export const Actions = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">{children}</ul>;

export function Action({ icon, label, hint, onClick, danger, busy }: { icon: ReactNode; label: string; hint?: string; onClick: () => void; danger?: boolean; busy?: boolean }) {
  return (
    <li>
      <button type="button" onClick={onClick} disabled={busy} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover active:bg-hover disabled:opacity-50">
        <span className={cn("grid size-6 shrink-0 place-items-center [&_svg]:size-[19px]", danger ? "text-danger-deep" : "text-fg-2")}>{busy ? <Loader2 className="animate-spin" /> : icon}</span>
        <span className="min-w-0 flex-1 leading-snug">
          <span className={cn("block text-[15.5px] font-semibold", danger ? "text-danger-deep" : "text-ink")}>{label}</span>
          {hint && <span className="block text-[13px] text-fg-2">{hint}</span>}
        </span>
      </button>
    </li>
  );
}
