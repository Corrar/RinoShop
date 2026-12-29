"use client";

import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { freeDeliveryName, type StoreKind } from "@/lib/verticals";
import { Wrong } from "./deal-discount";
import { SHAPES, SHAPE_NAME, pickShape, shapeExample, shapeOf, type DealShape } from "./deal-shapes";
import type { DealValues } from "./deal-values";

const Example = ({ shape, kind }: { shape: DealShape; kind: StoreKind }) => {
  const [before, gain, after] = shapeExample(shape, kind);
  return (
    <span className="text-[13px] leading-snug text-fg-2">
      {before}
      <b className="whitespace-nowrap font-semibold text-coral-deep">{gain}</b>
      {after}
    </span>
  );
};

/** Os tipos em cartões, cada um com um exemplo. Escolhido um, ficam só ele e o "Trocar": a tela segue para os campos dele */
export function DealTypePicker({ v, set, err, kind, question }: { v: DealValues; set: (next: Partial<DealValues>) => void; err: (k: string) => string[] | undefined; kind: StoreKind; question: ReactNode }) {
  const kept = useRef(new Map());
  const swap = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const now = shapeOf(v);
  const nameOf = (s: DealShape) => (s === "DELIVERY" ? freeDeliveryName(kind) : SHAPE_NAME[s]);
  const pick = (s: DealShape) => {
    set(pickShape(v, s, kept.current));
    setOpen(false);
    // o cartão tocado some: o foco e a tela ficam no que foi escolhido
    requestAnimationFrame(() => {
      swap.current?.focus({ preventScroll: true });
      swap.current?.scrollIntoView({ block: "nearest" });
    });
  };
  return (
    <>
      <input type="hidden" name="discountType" value={v.type} />
      {question}
      {now && !open ? (
        <div className="flex items-center gap-3 rounded-[18px] border-[1.5px] border-ink py-1.5 pl-4 pr-1.5">
          <b className="min-w-0 flex-1 text-[16px] font-semibold leading-tight text-ink">{nameOf(now)}</b>
          <button ref={swap} type="button" aria-expanded={false} onClick={() => setOpen(true)} className="h-11 shrink-0 scroll-my-32 rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-raised">
            Trocar<span className="sr-only"> o tipo de promoção</span>
          </button>
        </div>
      ) : (
        <div role="group" aria-label="Tipo de promoção" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SHAPES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={now === s}
              onClick={() => pick(s)}
              className={cn(
                "grid min-h-[62px] content-start gap-1 rounded-[18px] border-[1.5px] px-3 py-3 text-left transition-[border-color,transform] duration-150 hover:border-ink active:scale-[.98] sm:px-4",
                now === s ? "border-ink" : "border-line-2",
                // o nono, sozinho na última linha do celular
                s === "DELIVERY" && "max-sm:col-span-2",
              )}
            >
              <b className="text-[14.5px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[15px]">{nameOf(s)}</b>
              <Example shape={s} kind={kind} />
            </button>
          ))}
        </div>
      )}
      <Wrong text={err("discountType")} />
    </>
  );
}
