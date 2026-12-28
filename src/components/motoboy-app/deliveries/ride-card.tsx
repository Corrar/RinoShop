"use client";

import { useRef, type Ref } from "react";
import { ChevronUp, List, Loader2 } from "lucide-react";
import { distanceText } from "@/lib/distance";
import type { Delivery } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { isReturning } from "@/components/equipe/fail-state";
import type { placeOf, Step } from "./board";

/* O cartão de baixo de quem navega: o que falta e para onde, sempre à vista, e o botão da etapa. O resto abre no meio */

const round = "grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised";
/** arrastar menos que isto é toque */
const DRAG_PX = 24;

export function RideHead({ d, place, meters, n, of, open, controls, onToggle, onList }: { d?: Delivery; place: ReturnType<typeof placeOf>; /** metros que faltam; null = sem posição ou sem rota */ meters: number | null; n?: number; of: number; open: boolean; /** id do que abre */ controls: string; onToggle: (open: boolean) => void; onList: () => void }) {
  const from = useRef<number | null>(null);
  const dragged = useRef(false);
  const left = meters === null ? null : distanceText(meters / 1000);
  const stop = d && isReturning(d) ? "Voltar com o pedido" : d?.status === "READY" && d.fail?.state === "WAITING" ? "Esperando a loja responder" : n && of > 1 ? `Parada ${n} de ${of}` : left ? null : place.kind === "store" ? "Buscar o pedido" : "Entregar ao cliente";
  return (
    <div className="flex items-end gap-2 px-3 pb-2 pt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={controls}
        onClick={(e) => {
          // o toque que termina um arrasto não conta; o teclado (detail 0) sempre conta
          if (e.detail === 0 || !dragged.current) onToggle(!open);
        }}
        onPointerDown={(e) => {
          from.current = e.clientY;
          dragged.current = false;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (from.current === null || Math.abs(e.clientY - from.current) < DRAG_PX) return;
          onToggle(e.clientY < from.current);
          from.current = null;
          dragged.current = true;
        }}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
        className="grid min-w-0 flex-1 touch-none grid-cols-[minmax(0,1fr)] gap-1.5 rounded-[16px] text-left"
      >
        {/* no meio do cartão, contando o botão da direita */}
        <span aria-hidden className="mx-auto h-1 w-10 translate-x-[26px] rounded-full bg-line-2" />
        <span className="flex min-h-11 items-center gap-2.5">
          <span aria-hidden className={round}>
            <ChevronUp className={cn("size-5 transition-transform", open && "rotate-180")} />
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            {left && <b className="block text-[20px] font-bold tabular-nums tracking-[-0.02em] text-ink">{left} </b>}
            <span className={cn("block truncate", left ? "text-[14px] text-fg-2" : "text-[17px] font-bold tracking-[-0.01em] text-ink")}>{place.title} </span>
            {stop && <span className="block text-[12.5px] font-medium text-fg-2">{stop} </span>}
          </span>
          <span className="sr-only">{open ? "Recolher os detalhes" : "Ver os detalhes da entrega"}</span>
        </span>
      </button>
      <button type="button" onClick={onList} aria-label="Voltar para a lista" className={round}>
        <List className="size-5" aria-hidden />
      </button>
    </div>
  );
}

/** `step` null: voltando com o pedido, não há etapa para tocar */
export function RideFoot({ ref, step, busy, onStep }: { ref?: Ref<HTMLDivElement>; step: Step | null; busy: boolean; onStep: () => void }) {
  return (
    <div ref={ref} className="px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-1">
      {!step ? (
        <p className="pb-1 text-center text-[14.5px] font-medium leading-snug text-fg-2">A loja marca quando receber o pedido.</p>
      ) : (
        <button type="button" disabled={busy} onClick={onStep} className="press flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-2 text-[17px] font-bold leading-tight text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60">
          {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
          {step.label}
        </button>
      )}
    </div>
  );
}
