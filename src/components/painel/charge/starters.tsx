"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const chip = "inline-flex min-h-11 max-w-full items-center rounded-full border-[1.5px] px-4 text-left text-[14px] font-semibold leading-tight transition-colors";
/** quantas fichas aparecem antes do "Ver mais" */
const FIRST = 6;

/** O que falta cadastrar nesta profissão: um toque preenche o formulário inteiro, menos o preço */
export function Starters({ names, on, onTake }: { names: readonly string[]; /** a ficha já tocada */ on: string | null; onTake: (name: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <div className="grid gap-2">
      <p className="px-1 text-[13px] text-fg-2">Um toque e já vem preenchido</p>
      <div className="flex flex-wrap gap-2">
        {(all ? names : names.slice(0, FIRST)).map((n) => (
          <button key={n} type="button" data-starter aria-pressed={n === on} onClick={() => onTake(n)} className={cn(chip, n === on ? "border-ink bg-ink text-on-ink" : "border-transparent bg-card text-ink shadow-float hover:border-ink")}>
            {n}
          </button>
        ))}
        {!all && names.length > FIRST && (
          <button type="button" onClick={() => setAll(true)} className={cn(chip, "border-transparent text-fg-2 hover:text-ink")}>
            Ver mais
          </button>
        )}
      </div>
    </div>
  );
}

/** O app completou campos sozinho: diz isso e volta atrás com um toque */
export const FilledNotice = ({ price, onUndo }: { /** falta só o preço */ price: boolean; onUndo: () => void }) => (
  <div role="status" className="flex flex-wrap items-center gap-x-2 rounded-[18px] bg-sunken px-3.5 text-[13.5px] leading-snug text-fg">
    <Sparkles className="size-4 shrink-0 text-ink" aria-hidden />
    <span className="min-w-0 flex-1 py-3">
      Preenchi pelo que você faz.{price && <b className="font-semibold text-ink"> Falta só o seu preço.</b>}
    </span>
    <button type="button" onClick={onUndo} className="min-h-11 px-1 font-semibold text-ink underline underline-offset-4">
      Desfazer
    </button>
  </div>
);
