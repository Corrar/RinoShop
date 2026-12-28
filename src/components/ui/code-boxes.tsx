"use client";

import type { Ref } from "react";
import { cn } from "@/lib/utils";

const BOXES = 6;

/** Só os números do que foi digitado ou colado ("123 456" vale) */
export const codeDigits = (text: string) => text.replace(/\D/g, "").slice(0, BOXES);

/**
 * Código de 6 números em quadradinhos. Um campo de verdade, transparente, por cima deles: colar, apagar e o leitor de
 * tela funcionam como em qualquer campo. Não envia nada sozinho: quem usa decide o que fazer com o sexto número.
 */
export function CodeBoxes({ ref, id, name, value, busy, bad, describedBy, autoComplete = "off", glass, onChange, onEnter }: {
  ref?: Ref<HTMLInputElement>; id: string; name?: string; value: string; busy: boolean; bad: boolean; describedBy?: string;
  /** "one-time-code": o celular oferece o código que chegou */
  autoComplete?: "off" | "one-time-code";
  /** dentro de um cartão de vidro: quadradinho claro com o brilho da borda, sem mais uma camada de desfoque */
  glass?: boolean;
  onChange: (code: string) => void;
  /** Enter, quando o campo está dentro de outro formulário */
  onEnter?: () => void;
}) {
  const now = Math.min(value.length, BOXES - 1);
  return (
    <div className="group relative mx-auto mt-2.5 w-full max-w-[372px]">
      <div aria-hidden="true" className="flex gap-1.5">
        {Array.from({ length: BOXES }, (_, i) => (
          <span
            key={i}
            data-quadradinho
            className={cn(
              "grid h-14 min-w-0 flex-1 place-items-center rounded-[14px] border-[1.5px] text-[26px] font-bold leading-none tabular-nums text-ink transition-[border-color,box-shadow]",
              glass ? "bg-card/75" : "bg-card",
              i === BOXES / 2 && "ml-2.5",
              bad ? "border-danger" : value[i] ? "border-ink" : "border-fg-3/60",
              i === now && (bad ? "group-focus-within:ring-[3px] group-focus-within:ring-danger/25" : "group-focus-within:border-ink group-focus-within:ring-[3px] group-focus-within:ring-ink/15"),
            )}
          >
            {value[i] ?? (i === now && <span className="hidden h-6 w-0.5 animate-pulse rounded-full bg-ink group-focus-within:block motion-reduce:animate-none" />)}
          </span>
        ))}
      </div>
      <input
        ref={ref}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete={autoComplete}
        value={value}
        // sem disabled no envio: o teclado do celular fecharia a cada erro
        readOnly={busy}
        // sem maxLength: ele cortaria "123 456" antes de tirar o espaço
        onChange={(e) => onChange(codeDigits(e.target.value))}
        onPaste={(e) => {
          e.preventDefault();
          const pasted = codeDigits(e.clipboardData.getData("text"));
          if (pasted && !busy) onChange(pasted);
        }}
        onKeyDown={
          onEnter &&
          ((e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            onEnter();
          })
        }
        // o cursor não aparece: fica sempre no fim, onde está o destaque
        onSelect={(e) => {
          const el = e.currentTarget;
          if (el.selectionStart === el.selectionEnd && el.selectionEnd !== el.value.length) el.setSelectionRange(el.value.length, el.value.length);
        }}
        aria-invalid={bad ? true : undefined}
        aria-describedby={describedBy}
        className="absolute inset-0 size-full cursor-text rounded-[14px] bg-transparent text-[16px] text-transparent caret-transparent outline-none selection:bg-transparent"
      />
    </div>
  );
}
