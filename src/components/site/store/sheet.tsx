"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVisibleViewport } from "@/components/site/use-visible-viewport";
import { isNavigationClick, popOutcome, pushSheetEntry, releaseSheetEntry, sheetEntryDepth } from "@/lib/sheet-history";

/* ==========================================================================
   Sheet: "bottom sheet" no celular e modal centralizado no desktop.
   Acessível (role=dialog, aria-modal, foco preso, Esc, devolve o foco),
   animado (entrada via @starting-style, saída por transição), trava a
   rolagem do body e pode ser arrastado para baixo para fechar no celular.
   O Voltar do Android fecha a janela (entrada própria no histórico).
   ========================================================================== */

let locks = 0;
let saved: { overflow: string; paddingRight: string } | null = null;
function lockBody() {
  if (locks++ > 0) return;
  const b = document.body;
  saved = { overflow: b.style.overflow, paddingRight: b.style.paddingRight };
  const bar = window.innerWidth - document.documentElement.clientWidth;
  b.style.overflow = "hidden";
  if (bar > 0) b.style.paddingRight = `${bar}px`;
}
function unlockBody() {
  if (--locks > 0 || !saved) return;
  document.body.style.overflow = saved.overflow;
  document.body.style.paddingRight = saved.paddingRight;
  saved = null;
}

/** pilha de sheets abertos: Esc/Tab só valem para o do topo */
const stack: string[] = [];

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

const SIZES = {
  sm: "sm:max-w-[420px]",
  md: "sm:max-w-[540px]",
  lg: "sm:max-w-[860px]",
} as const;

export function Sheet({
  open,
  onClose,
  label,
  labelledBy,
  size = "md",
  className,
  children,
  showHandle = true,
  busy = false,
}: {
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
}) {
  const [present, setPresent] = useState(open);
  // estado derivado: abrir monta imediatamente; fechar espera a transição
  if (open && !present) setPresent(true);

  const id = useId();
  // teclado aberto: a camada encolhe para a área visível e a folha sobe junto
  const visible = useVisibleViewport(present);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  });

  // trava de rolagem + pilha + foco
  useEffect(() => {
    if (!present) return;
    lockBody();
    stack.push(id);
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const target = panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel;
    target?.focus({ preventScroll: true });

    function onKey(e: KeyboardEvent) {
      if (stack[stack.length - 1] !== id || !panelRef.current) return;
      if (e.key === "Escape") {
        // Esc com a lista de um select aberta fecha só a lista
        if (e.target instanceof HTMLOptionElement) return;
        e.preventDefault();
        if (!busyRef.current) onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (!items.length) {
        e.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!panelRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const i = stack.lastIndexOf(id);
      if (i !== -1) stack.splice(i, 1);
      unlockBody();
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [present, id]);

  // Voltar do Android (gesto ou botão) fecha a janela em vez de sair da página: abrir cria
  // uma entrada no histórico; fechar pelo X, arrasto, fundo ou Esc tira a entrada
  const entry = useRef(0);
  // link tocado dentro da janela (ex.: "Acompanhar pedido"): fechar não pode voltar no histórico
  const navigating = useRef(false);
  useEffect(() => {
    if (!open) {
      if (entry.current) releaseSheetEntry(window.history, entry.current, { navigating: navigating.current });
      entry.current = 0;
      navigating.current = false;
      return;
    }
    navigating.current = false;
    // em modo estrito o efeito roda duas vezes: não cria a entrada de novo
    if (!entry.current || sheetEntryDepth(window.history.state) !== entry.current) entry.current = pushSheetEntry(window.history);
    const depth = entry.current;
    const page = window.location.pathname;
    function onPop() {
      const outcome = popOutcome(depth, window.history.state, { busy: busyRef.current, samePage: window.location.pathname === page });
      if (outcome === "stay") return;
      if (outcome === "hold") {
        // a entrada da janela ainda está logo à frente: volta para ela, sem criar outra
        window.history.forward();
        return;
      }
      // o próprio Voltar já tirou a entrada
      entry.current = 0;
      onCloseRef.current();
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  // fallback: desmonta mesmo sem transitionend (ex.: movimento reduzido)
  useEffect(() => {
    if (open || !present) return;
    const t = window.setTimeout(() => setPresent(false), 420);
    return () => window.clearTimeout(t);
  }, [open, present]);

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

  if (!present || typeof document === "undefined") return null;
  const closing = !open;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center pt-[env(safe-area-inset-top)] sm:items-center sm:p-6"
      style={visible}
      data-state={closing ? "closed" : "open"}
    >
      <div
        aria-hidden
        onClick={busy ? undefined : onClose}
        className={cn(
          "absolute inset-0 bg-black/50 transition-opacity duration-300 ease-soft starting:opacity-0 motion-reduce:transition-none",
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
        onClickCapture={(e) => {
          // roda antes do onClick do link (que costuma fechar a janela): marca que é navegação
          const a = (e.target as HTMLElement).closest?.("a[href]");
          if (a instanceof HTMLAnchorElement && isNavigationClick(e.nativeEvent, a, window.location.origin)) navigating.current = true;
        }}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && closing) setPresent(false);
        }}
        className={cn(
          "relative flex max-h-[min(92dvh,100%)] w-full flex-col overflow-hidden rounded-t-[16px] bg-card shadow-pop outline-none",
          "transition-[translate,scale,opacity] duration-[380ms] ease-soft motion-reduce:transition-none",
          "starting:translate-y-full sm:max-h-[min(88dvh,880px)] sm:rounded-[12px] sm:starting:translate-y-5 sm:starting:scale-[.97] sm:starting:opacity-0",
          closing && "translate-y-full sm:translate-y-5 sm:scale-[.97] sm:opacity-0 sm:duration-200",
          SIZES[size],
          className,
        )}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {showHandle && (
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
