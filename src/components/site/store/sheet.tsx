"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVisibleViewport } from "@/components/site/use-visible-viewport";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { trapKeys } from "@/components/ui/use-modal";
import { lockPage } from "@/lib/page-lock";

/* ==========================================================================
   Sheet: "bottom sheet" no celular e modal centralizado no desktop.
   Acessível (role=dialog, aria-modal, foco preso, Esc, devolve o foco),
   animado (entrada via @starting-style, saída por transição), trava a
   rolagem da página e pode ser arrastado para baixo para fechar no celular.
   O Voltar do Android fecha a janela (entrada própria no histórico).
   Com `full`, no celular ela ocupa a tela inteira (quem usa cuida das margens
   do aparelho e do botão de voltar); no desktop nada muda.
   ========================================================================== */

/** A janela abriu sozinha: ninguém tocou nem usou o teclado desde que a página carregou (link de produto) */
export const openedByItself = (nav: { userActivation?: { hasBeenActive: boolean } }) => nav.userActivation?.hasBeenActive === false;

const SIZES = {
  sm: "sm:max-w-[420px]",
  md: "sm:max-w-[540px]",
  lg: "sm:max-w-[860px]",
} as const;

type SheetProps = {
  open: boolean;
  onClose: () => void;
  /** rótulo acessível (quando não há título visível) */
  label?: string;
  /** id do título visível */
  labelledBy?: string;
  size?: keyof typeof SIZES;
  className?: string;
  children: ReactNode;
  showHandle?: boolean;
  /** não deixa fechar pelo fundo, Esc, arrasto ou Voltar (o X é de quem usa: SheetHeader `busy`) */
  busy?: boolean;
  /** janela em passos: o Voltar do celular volta um e responde true; false = fecha */
  onStep?: () => boolean;
  /** celular: tela cheia, sem cantos, alça nem fundo escuro */
  full?: boolean;
};

export function Sheet(props: SheetProps) {
  const [present, setPresent] = useState(props.open);
  // estado derivado: abrir monta imediatamente; fechar espera a transição
  if (props.open && !present) setPresent(true);
  return present ? <Panel {...props} onGone={() => setPresent(false)} /> : null;
}

/** A janela enquanto está na tela, contando a animação de saída */
function Panel({ open, onClose, label, labelledBy, size = "md", className, children, showHandle = true, busy = false, full = false, onStep, onGone }: SheetProps & { onGone: () => void }) {
  // teclado aberto: a camada encolhe para a área visível e a folha sobe junto
  const visible = useVisibleViewport(true);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onCloseRef.current = onClose;
    onGoneRef.current = onGone;
    busyRef.current = busy;
  });

  // teclado: foco dentro da janela enquanto ela está na tela
  useEffect(() => {
    const panel = panelRef.current;
    // sem toque antes, o foco num botão aparece com o anel preto de quem usa teclado: vai para a janela, que não tem anel
    const target = (openedByItself(navigator) ? null : panel?.querySelector<HTMLElement>("[data-autofocus]")) ?? panel;
    return trapKeys(() => panelRef.current, { focus: target, onEscape: () => void (busyRef.current || onCloseRef.current()) });
  }, []);

  // a página atrás solta já ao fechar, sem esperar a animação
  useEffect(() => (open ? lockPage() : undefined), [open]);

  // Voltar do Android (gesto ou botão) fecha a janela em vez de sair da página, e a página de um link tocado
  // dentro dela (ex.: termos de uso) entra no lugar dela: o Voltar de lá cai direto na loja
  const router = useRouter();
  useBackToClose(open, onClose, {
    busy,
    onStep,
    // na mesma página (ex.: ordenar a lista) a rolagem fica onde está
    links: { box: panelRef, visit: (to, same) => router.replace(to, { scroll: !same || to.includes("#") }) },
  });

  // fallback: desmonta mesmo sem transitionend (ex.: movimento reduzido)
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(() => onGoneRef.current(), 420);
    return () => window.clearTimeout(t);
  }, [open]);

  /* arrastar para fechar (celular) */
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" || window.matchMedia("(min-width: 640px)").matches) return;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    const panel = panelRef.current;
    if (!d || !panel) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.style.transition = "none";
    panel.style.translate = `0 ${d.dy}px`;
  }
  function onPointerUp() {
    const d = drag.current;
    const panel = panelRef.current;
    drag.current = null;
    if (!d || !panel) return;
    const velocity = d.dy / Math.max(1, performance.now() - d.t);
    panel.style.transition = "";
    panel.style.translate = "";
    if (d.dy > 110 || (d.dy > 30 && velocity > 0.6)) {
      if (!busyRef.current) onCloseRef.current();
    }
  }

  if (typeof document === "undefined") return null;
  const closing = !open;

  return createPortal(
    <div
      className={cn("fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6", !full && "pt-[env(safe-area-inset-top)]")}
      style={visible}
      data-state={closing ? "closed" : "open"}
    >
      <div
        aria-hidden
        onClick={busy || closing ? undefined : onClose}
        className={cn(
          "absolute inset-0 bg-black/50 transition-opacity duration-300 ease-soft starting:opacity-0 motion-reduce:transition-none",
          // tela cheia: no lugar do escuro, a cor da própria folha (vale também atrás do teclado enquanto ele abre)
          full && "max-sm:fixed max-sm:bg-card",
          closing && "opacity-0",
        )}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && closing) onGone();
        }}
        className={cn(
          "relative flex w-full flex-col overflow-hidden bg-card outline-none sm:shadow-pop",
          "transition-[translate,scale,opacity] duration-[380ms] ease-soft motion-reduce:transition-none sm:pb-[env(safe-area-inset-bottom)]",
          full
            ? "h-full starting:translate-y-10 starting:opacity-0 max-sm:duration-[280ms] sm:h-auto"
            : "max-h-[min(92dvh,100%)] rounded-t-[16px] pb-[env(safe-area-inset-bottom)] shadow-pop starting:translate-y-full",
          "sm:max-h-[min(88dvh,880px)] sm:rounded-[12px] sm:starting:translate-y-5 sm:starting:scale-[.97] sm:starting:opacity-0",
          // saindo: o segundo toque de um toque duplo não vale (cai no fundo, que segura)
          closing && "pointer-events-none",
          closing && (full ? "translate-y-10 opacity-0" : "translate-y-full"),
          closing && "sm:translate-y-5 sm:scale-[.97] sm:opacity-0 sm:duration-200",
          SIZES[size],
          className,
        )}
      >
        {showHandle && !full && (
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute inset-x-0 top-0 z-20 flex h-7 touch-none justify-center pt-2 sm:hidden"
          >
            <i className="h-1 w-10 rounded-full bg-black/15" />
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Botão "fechar" redondo (sobre imagem: tone="glass") */
export function SheetClose({
  onClick,
  tone = "solid",
  className,
  label = "Fechar",
  disabled,
}: {
  onClick: () => void;
  tone?: "solid" | "glass";
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full transition-[transform,background-color] duration-200 ease-spring active:scale-90 disabled:pointer-events-none disabled:opacity-40",
        tone === "glass" ? "bg-card text-coral shadow-[0_2px_8px_rgb(0_0_0/.18)] hover:bg-sunken" : "text-coral hover:bg-coral-soft",
        className,
      )}
    >
      <X className="size-5 sm:size-[22px]" strokeWidth={2} />
    </button>
  );
}

/** Cabeçalho padrão: título + fechar */
export function SheetHeader({
  title,
  titleId,
  eyebrow,
  onClose,
  className,
  busy,
}: {
  title: ReactNode;
  titleId: string;
  eyebrow?: ReactNode;
  onClose: () => void;
  className?: string;
  /** janela ocupada: o X fica desligado */
  busy?: boolean;
}) {
  return (
    <div className={cn("flex shrink-0 items-center gap-3 border-b border-line px-4 pb-2.5 pt-5 sm:items-start sm:px-5 sm:pb-3.5", className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && <div className="mb-0.5 text-[12.5px] sm:text-[13px] text-fg-2">{eyebrow}</div>}
        <h2 id={titleId} className="text-[16px] sm:text-[18px] font-semibold leading-tight text-ink">
          {title}
        </h2>
      </div>
      <SheetClose onClick={onClose} disabled={busy} className="hit relative z-30 -mr-1.5 sm:mr-0" />
    </div>
  );
}
