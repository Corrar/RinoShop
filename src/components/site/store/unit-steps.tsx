"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Check, CopyCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitUnit, unitReady, unitSummary, type UnitStep } from "./unit-path";

/* Montagem em passos na ficha: a faixa com as unidades e o título da que está na tela */

type Picked = Readonly<Record<string, readonly string[]>>;

function UnitName({ name }: { name: string }) {
  const [base, n] = splitUnit(name);
  return (
    <span className="flex min-w-0 flex-1 gap-[.28em] text-[14px] font-semibold leading-tight">
      <span className="truncate">{base}</span>
      {n && <span className="shrink-0 tabular-nums">{n}</span>}
    </span>
  );
}

/** A faixa: um cartão por unidade, com o que já foi escolhido nela. A atual é a escura; a pronta leva o ✓. Tocar troca */
export function UnitTabs({ steps, picked, at, seen, onPick }: { steps: readonly UnitStep[]; picked: Picked; at: number; seen: readonly number[]; onPick: (i: number) => void }) {
  const row = useRef<HTMLOListElement>(null);
  // com muitas unidades a faixa rola de lado: a atual fica à vista, sem mexer na rolagem da ficha
  useEffect(() => {
    const el = row.current;
    const tab = el?.children[at];
    if (!el || !(tab instanceof HTMLElement) || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
  }, [at]);
  const fits = steps.length <= 3;
  return (
    <ol ref={row} aria-label="O que você monta" className={cn("no-scrollbar relative flex gap-2 px-4 py-1 sm:px-6", !fits && "overflow-x-auto overscroll-x-contain")}>
      {steps.map((s, i) => {
        const on = i === at;
        const summary = unitSummary(s, picked);
        const free = s.groups.every((g) => g.min === 0);
        const done = on ? unitReady(s, picked) : seen.includes(i) && (free || unitReady(s, picked));
        const text = summary || (on ? "Escolhendo" : done ? "Sem escolhas" : free ? "Escolha se quiser" : "Falta escolher");
        return (
          <li key={s.name} className={cn("min-w-0", fits ? "flex-1 basis-0" : "w-[124px] shrink-0")}>
            <button
              type="button"
              aria-current={on ? "step" : undefined}
              aria-label={`${s.name}${done ? ", pronto" : ""}: ${text}`}
              onClick={() => onPick(i)}
              className={cn(
                "press flex h-full min-h-[72px] w-full flex-col gap-1 rounded-[16px] px-3 py-2.5 text-left transition-colors duration-200 motion-reduce:transition-none",
                on ? "bg-ink text-on-ink" : "bg-(--group) text-ink [@media(hover:hover)]:hover:bg-hover",
              )}
            >
              <span className="flex w-full min-w-0 items-center gap-1.5">
                <UnitName name={s.name} />
                {done && (
                  <span aria-hidden className="pop-in grid size-[18px] shrink-0 place-items-center rounded-full bg-mint text-white">
                    <Check className="size-3" strokeWidth={3.4} />
                  </span>
                )}
              </span>
              <span className={cn("line-clamp-2 text-[12.5px] leading-[1.3] [overflow-wrap:anywhere]", on ? "opacity-80" : "text-fg-2")}>{text}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** O título da unidade na tela. Recebe o foco ao trocar de passo: o leitor de tela diz em qual está */
export function UnitHead({ name, at, of, headRef, repeat }: { name: string; at: number; of: number; headRef: RefObject<HTMLHeadingElement | null>; /** copiar a unidade: o que o botão diz antes e depois */ repeat: { label: string; done: string; same: boolean; onRepeat: () => void } | null }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 sm:px-6">
      <h3 ref={headRef} tabIndex={-1} className="min-w-0 break-words text-[17px] font-semibold leading-tight text-ink outline-none">
        {name}
        <span className="ml-2 whitespace-nowrap text-[13px] font-medium tabular-nums text-fg-2">
          <span className="sr-only">, </span>
          {at + 1} de {of}
        </span>
      </h3>
      {repeat && (
        // continua no lugar depois de usado: quem está no teclado não perde o foco
        <button
          type="button"
          aria-disabled={repeat.same || undefined}
          onClick={repeat.same ? undefined : repeat.onRepeat}
          className={cn(
            "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full text-left text-[13.5px] font-semibold leading-tight transition-colors",
            repeat.same ? "cursor-default text-mint" : "press border-[1.5px] border-line-2 px-4 text-ink hover:border-ink",
          )}
        >
          {repeat.same ? <Check className="size-4 shrink-0" strokeWidth={2.8} aria-hidden /> : <CopyCheck className="size-4 shrink-0" strokeWidth={2.2} aria-hidden />}
          <span aria-live="polite">{repeat.same ? repeat.done : repeat.label}</span>
        </button>
      )}
    </div>
  );
}

/** A ficha reabriu com a montagem que tinha ficado no meio */
export function ResumedNote({ undo, onUndo }: { undo: string; onUndo: () => void }) {
  return (
    <p role="status" className="mx-4 flex min-h-11 flex-wrap items-center gap-x-2 rounded-[14px] bg-(--group) px-3.5 py-1 text-[13.5px] leading-snug text-fg-2 sm:mx-6">
      <span>Continuamos de onde você parou.</span>
      <button type="button" onClick={onUndo} className="hit relative py-2 font-semibold text-ink underline underline-offset-2">
        {undo}
      </button>
    </p>
  );
}
