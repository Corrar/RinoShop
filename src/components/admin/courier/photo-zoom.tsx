"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Loader2, Minus, Plus, RotateCw, X } from "lucide-react";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { cn } from "@/lib/utils";

const MAX = 6;
const START = { s: 1, x: 0, y: 0 };
type View = typeof START;

/**
 * Documento em tela cheia: pinça, dois toques ou os botões aproximam; o dedo arrasta; o botão de girar serve para foto
 * que veio deitada. `strip`: os outros arquivos, para comparar sem sair daqui. `src` null = ainda vindo.
 */
export function PhotoZoom({ src, label, onClose, strip }: { src: string | null; label: string; onClose: () => void; strip?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const points = useRef(new Map<number, { x: number; y: number }>());
  const lastTap = useRef(0);
  const moved = useRef(false);
  const [view, setView] = useState<View>(START);
  const [turn, setTurn] = useState(0);
  const [shown, setShown] = useState(src);
  // outro arquivo na mesma janela: começa inteiro e em pé
  if (shown !== src) {
    setShown(src);
    setView(START);
    setTurn(0);
  }
  useModal(box, onClose);
  useBackToClose(true, onClose);

  /** o ponto tocado, contado do meio da área */
  const at = (x: number, y: number) => {
    const r = area.current!.getBoundingClientRect();
    return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
  };
  /** a imagem nunca some pela borda */
  const keep = (v: View): View => {
    const r = area.current!.getBoundingClientRect();
    const [mx, my] = [((v.s - 1) * r.width) / 2, ((v.s - 1) * r.height) / 2];
    return { s: v.s, x: Math.max(-mx, Math.min(mx, v.x)), y: Math.max(-my, Math.min(my, v.y)) };
  };
  const zoom = (by: number, p = { x: 0, y: 0 }) =>
    setView((v) => {
      const s = Math.max(1, Math.min(MAX, v.s * by));
      const k = s / v.s;
      return keep({ s, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k });
    });

  function onDown(e: PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size === 1) moved.current = false;
  }
  function onMove(e: PointerEvent) {
    const from = points.current.get(e.pointerId);
    if (!from) return;
    const to = { x: e.clientX, y: e.clientY };
    const other = [...points.current].find(([id]) => id !== e.pointerId)?.[1];
    if (Math.hypot(to.x - from.x, to.y - from.y) > 3) moved.current = true;
    points.current.set(e.pointerId, to);
    if (!other) return setView((v) => (v.s > 1 ? keep({ s: v.s, x: v.x + to.x - from.x, y: v.y + to.y - from.y }) : v));
    moved.current = true;
    const [was, is] = [Math.hypot(from.x - other.x, from.y - other.y), Math.hypot(to.x - other.x, to.y - other.y)];
    if (was > 0) zoom(is / was, at((to.x + other.x) / 2, (to.y + other.y) / 2));
  }
  function onUp(e: PointerEvent) {
    points.current.delete(e.pointerId);
    if (moved.current || e.type === "pointercancel") return;
    if (e.timeStamp - lastTap.current < 320) {
      if (view.s > 1) setView(START);
      else zoom(2.5, at(e.clientX, e.clientY));
      lastTap.current = 0;
    } else lastTap.current = e.timeStamp;
  }

  const side = turn % 180 !== 0;
  const tool = "press grid size-11 place-items-center rounded-full bg-white/15 text-white disabled:opacity-40";
  return createPortal(
    <div ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className="fixed inset-0 z-[80] flex flex-col bg-black text-white outline-none">
      <header className="flex items-center gap-2 px-4 pb-2 pt-[max(.75rem,env(safe-area-inset-top))]">
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold">{label}</h2>
        <button type="button" className={tool} onClick={() => setTurn((t) => t + 90)} aria-label="Girar a imagem">
          <RotateCw className="size-5" />
        </button>
        <button type="button" className={tool} onClick={() => zoom(1 / 1.6)} disabled={view.s <= 1} aria-label="Afastar">
          <Minus className="size-5" />
        </button>
        <button type="button" className={tool} onClick={() => zoom(1.6)} disabled={view.s >= MAX} aria-label="Aproximar">
          <Plus className="size-5" />
        </button>
        <button type="button" className={tool} onClick={onClose} aria-label="Fechar">
          <X className="size-5" />
        </button>
      </header>
      <div
        ref={area}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={(e) => zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, at(e.clientX, e.clientY))}
        className={cn("relative min-h-0 flex-1 touch-none select-none overflow-hidden [container-type:size]", view.s > 1 ? "cursor-grab" : "cursor-zoom-in")}
      >
        {src ? (
          <img
            src={src}
            alt={label}
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none object-contain"
            style={{ width: side ? "100cqh" : "100cqw", height: side ? "100cqw" : "100cqh", transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.s}) rotate(${turn}deg)` }}
          />
        ) : (
          <span role="status" className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-[13px]">
            <Loader2 className="size-6 animate-spin" aria-hidden /> Abrindo…
          </span>
        )}
      </div>
      <footer className="grid gap-2 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3">{strip}</footer>
    </div>,
    document.body,
  );
}
