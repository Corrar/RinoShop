"use client";

import { useId } from "react";
import { money } from "@/lib/format";
import type { OptionChoice, OptionGroup } from "@/lib/cart";
import { cn } from "@/lib/utils";
import type { CardState } from "./sheet-fields";

/** Tamanho ou cor da roupa: um botão por escolha, direto na ficha. O que acabou fica apagado, riscado e não dá para tocar */
export function AxisPicker({
  group: g,
  selected,
  sold,
  note,
  price = (c) => (c.price > 0 ? `+ ${money(c.price)}` : ""),
  onPick,
  disabled,
  error,
  tries,
}: {
  group: OptionGroup;
  selected: string | null;
  /** ids do que não tem unidade */
  sold: ReadonlySet<string>;
  /** embaixo do título, só quando importa: "Última unidade" */
  note: string;
  price?: (c: OptionChoice) => string;
  onPick: (choiceId: string) => void;
  disabled: boolean;
} & CardState) {
  const name = useId();
  const missing = error && (g.axis === "color" ? "Escolha a cor" : "Escolha o tamanho");
  return (
    <section role="group" aria-labelledby={`${name}-t`} aria-describedby={`${name}-n`} data-group={g.id} className="mx-4 scroll-mt-1 sm:mx-6 sm:scroll-mt-20">
      <div className="flex min-h-6 items-center justify-between gap-2.5">
        <span id={`${name}-t`} className="min-w-0 break-words text-[16px] font-semibold leading-snug text-ink">
          {g.name}
        </span>
        {selected === null && <span className={cn("shrink-0 rounded-[6px] px-1.5 py-1 text-[11px] font-semibold leading-none", error ? "bg-coral text-white" : "bg-ink text-on-ink")}>Obrigatório</span>}
      </div>
      <p id={`${name}-n`} aria-live="polite" className="mt-0.5 text-[13px] font-semibold leading-snug text-coral-deep empty:hidden">
        {missing || note}
      </p>
      {/* a cada tentativa o leitor de tela diz de novo o que falta */}
      {missing && (
        <p key={tries} role="alert" className="sr-only">
          {missing}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {g.choices.map((c) => {
          const out = sold.has(c.id);
          const extra = price(c);
          return (
            <label
              key={c.id}
              className={cn(
                "relative grid min-h-12 min-w-[54px] max-w-full place-items-center content-center rounded-[14px] border px-3.5 py-1.5 text-center text-[15px] leading-tight transition-colors motion-reduce:transition-none",
                "has-checked:border-ink has-checked:bg-ink has-checked:text-on-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
                out ? "border-line font-medium text-fg-3" : "border-line-2 font-semibold text-ink",
                out || disabled ? "cursor-not-allowed" : "cursor-pointer",
                disabled && !out && "opacity-45",
              )}
            >
              <input type="radio" name={name} value={c.id} checked={selected === c.id} disabled={out || disabled} onChange={() => onPick(c.id)} className="absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-[inherit] outline-none" />
              <span className={cn("max-w-full break-words", out && "line-through")}>{c.name}</span>
              {out ? <span className="sr-only"> acabou</span> : extra && <span className="mt-0.5 text-[12px] font-medium tabular-nums opacity-75">{extra}</span>}
            </label>
          );
        })}
      </div>
    </section>
  );
}
