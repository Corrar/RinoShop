"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useVisibleViewport } from "@/components/site/use-visible-viewport";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { cn } from "@/lib/utils";

/* Janelas da impressora: o conteúdo corre por baixo dos botões de vidro. As cores do palco ficam em globals.css (.pr-) */

/** Botão de vidro: a segunda opção, ao lado do botão preto */
export const glassButton =
  "glass inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[15px] font-semibold text-ink transition-transform active:scale-[.98] disabled:opacity-45 [&_svg]:size-[18px]";
const round = "glass grid size-11 shrink-0 place-items-center rounded-full text-ink transition-transform active:scale-95 disabled:opacity-45";

/**
 * Do tamanho de uma tela só, em todos os passos: a janela não pula de altura. No celular o palco fica em cima e rola
 * junto; no computador ele fica ao lado, parado.
 */
export function GlassWindow({
  title,
  note,
  stage,
  bar,
  footer,
  step,
  onClose,
  onBack,
  backLabel = "Voltar",
  onExit,
  busy = false,
  over = false,
  still = false,
  children,
}: {
  title: string;
  note?: ReactNode;
  /** o palco (Stage) */
  stage?: ReactNode;
  /** busca de vidro: embaixo no celular, em cima no computador */
  bar?: ReactNode;
  /** ação principal, na barra de vidro */
  footer?: ReactNode;
  /** muda a cada passo: a tela nova começa do alto */
  step?: string;
  /** Esc, Voltar do celular e toque fora */
  onClose: () => void;
  onBack?: () => void;
  backLabel?: string;
  /** o X, quando ele fecha mais que esta janela */
  onExit?: () => void;
  busy?: boolean;
  /** abre em cima de outra igual: não escurece de novo */
  over?: boolean;
  /** continua a anterior: entra sem subir */
  still?: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useModal(box, onClose, busy);
  useBackToClose(true, onClose, { busy });
  const visible = useVisibleViewport(true);
  const staged = Boolean(stage);
  useEffect(() => {
    // com chaves: no Chrome novo o scrollTo devolve uma Promise, e o React a chamaria ao desmontar
    scroller.current?.scrollTo({ top: 0 });
  }, [step]);
  // o título saiu por cima: aparece pequeno entre os botões
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => {
      const r = head.current?.getBoundingClientRect();
      const top = el.getBoundingClientRect().top;
      // no celular o título vem de baixo do palco e passaria por trás do botão de voltar
      box.current?.toggleAttribute("data-title", Boolean(r) && el.scrollTop > 8 && (staged && el.clientWidth < 768 ? r!.top < top + 56 : r!.bottom < top + 24));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    return () => el.removeEventListener("scroll", update);
  }, [staged]);
  // no corpo da página: o conteúdo do painel cria camadas próprias e a barra de abas ficaria por cima
  return createPortal(
    <div style={visible} className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="Fechar" tabIndex={-1} onClick={() => busy || onClose()} className={cn("absolute inset-0", !over && "bg-black/45 backdrop-blur-[6px]", !over && !still && "transition-opacity duration-200 starting:opacity-0")} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={cn(
          "pr-box group/box relative flex h-[92dvh] max-h-full w-full max-w-[560px] flex-col overflow-hidden rounded-t-[32px] bg-bg shadow-pop outline-none md:h-[660px] md:max-w-[900px] md:rounded-[32px]",
          still ? "" : over ? "transition-[translate,opacity] duration-300 ease-soft motion-reduce:transition-none starting:translate-x-8 starting:opacity-0" : "transition-[translate,opacity] duration-300 ease-soft motion-reduce:transition-none starting:translate-y-10 starting:opacity-0",
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-2 p-3 md:p-4 [&>*]:pointer-events-auto">
          {onBack && (
            <button type="button" onClick={onBack} disabled={busy} aria-label={backLabel} className={round}>
              <ChevronLeft className="size-5" />
            </button>
          )}
          <span aria-hidden className={cn("!pointer-events-none flex min-w-0 flex-1", bar ? "justify-start" : "justify-center", stage && "md:pl-[340px]")}>
            <span className="glass max-w-full -translate-y-2 truncate rounded-full px-4 py-2.5 text-[14px] font-semibold leading-5 text-ink opacity-0 transition-[opacity,translate] duration-200 group-data-title/box:translate-y-0 group-data-title/box:opacity-100">{title}</span>
          </span>
          <button type="button" onClick={onExit ?? onClose} disabled={busy} aria-label="Fechar" className={cn(round, "ml-auto")}>
            <X className="size-5" />
          </button>
        </div>
        {/* antes da lista: quem usa teclado chega na busca primeiro */}
        {bar && <div className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 md:inset-x-auto md:bottom-auto md:right-[72px] md:top-4 md:w-[300px]">{bar}</div>}
        <div ref={scroller} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-20 [container-type:size]", (footer || bar) && "scroll-pb-28", bar && "md:scroll-pb-6", stage && "md:grid md:grid-cols-[352px_minmax(0,1fr)]")}>
          {stage}
          <div className={cn("grid auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 md:px-6", stage ? "pt-5 md:pt-6" : "pt-5", footer || bar ? "pb-28" : "pb-[max(24px,env(safe-area-inset-bottom))]", bar && "md:pb-6")}>
            <div className={cn("px-1", stage ? "md:pr-14" : bar ? "pr-14 md:pr-[340px]" : "pr-14", onBack && !stage && "pt-14")}>
              <h2 ref={head} id={id} className="text-[24px] font-bold leading-[1.1] transition-opacity duration-200 group-data-title/box:opacity-0 tracking-[-0.03em] text-ink [overflow-wrap:anywhere] md:text-[26px]">
                {title}
              </h2>
              {note && <p className="mt-1.5 text-[14.5px] leading-snug text-fg-2">{note}</p>}
            </div>
            {children}
          </div>
        </div>
        {footer && (
          <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-bg via-bg/70 to-transparent px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-10 md:px-5 md:pb-4", stage && "md:left-[352px]")}>
            <div className="glass pointer-events-auto flex items-center gap-2 rounded-full p-1.5">{footer}</div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Passos ligados por uma linha */
export function Steps({ list, bullets, className }: { list: ReactNode[]; /** o que conferir, sem ordem */ bullets?: boolean; className?: string }) {
  const List = bullets ? "ul" : "ol";
  return (
    <List className={cn("grid px-1 text-[15px] leading-snug text-fg", bullets && "gap-3", className)}>
      {list.map((t, i) => (
        <li key={i} className={cn("relative flex gap-3", !bullets && "pb-5 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:bottom-0 [&:not(:last-child)]:before:left-[12.5px] [&:not(:last-child)]:before:top-7 [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-line-2")}>
          {bullets ? <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-coral" /> : <span className="grid size-[26px] shrink-0 place-items-center rounded-full bg-ink text-[13px] font-semibold tabular-nums text-on-ink">{i + 1}</span>}
          <span className={cn("min-w-0", !bullets && "pt-[3px]")}>{t}</span>
        </li>
      ))}
    </List>
  );
}

/** Lista de linhas num cartão só: dicas que abrem e outros caminhos */
export const Rows = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">{children}</div>;
const row = "flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left text-[14.5px] font-semibold leading-snug text-ink transition-colors hover:bg-hover focus-visible:![outline-offset:-3px] disabled:opacity-45 [&_svg]:shrink-0";

export function Tip({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <details className="group/tip">
      <summary className={cn(row, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <span className="text-fg-2 [&_svg]:size-[18px]">{icon}</span>
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown className="size-4 text-fg-3 transition-transform group-open/tip:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4 pl-[46px] text-[14px] leading-snug text-fg-2">{children}</div>
    </details>
  );
}

export function RowLink({ icon, children, onClick, href, download, disabled }: { icon: ReactNode; children: ReactNode; onClick?: () => void; href?: string; /** baixa em vez de abrir */ download?: boolean; disabled?: boolean }) {
  const body = (
    <>
      <span className="text-fg-2 [&_svg]:size-[18px]">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight className="size-4 text-fg-3" aria-hidden />
    </>
  );
  if (href)
    return (
      <a href={href} onClick={onClick} {...(download ? { download: true } : { target: "_blank", rel: "noopener noreferrer" })} className={row}>
        {body}
      </a>
    );
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={row}>
      {body}
    </button>
  );
}
