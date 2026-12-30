"use client";

import type { ComponentProps, ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { caretAfter, DOCS, docDone, docProblem, docRest, type DocKind } from "./doc-mask";
import { said, SField, SInput } from "./signup-kit";

/**
 * Campo de documento, data, telefone ou placa. O formato fica à vista: o que falta aparece em cinza depois do que já foi
 * digitado. Inteiro, o número é conferido na hora, sem esperar o Continuar.
 */
export function DocField({ kind, id, label, value, onChange, hint, error, optional, ...input }: {
  kind: DocKind; id: string; label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; error?: string; optional?: boolean;
} & Pick<ComponentProps<"input">, "autoComplete">) {
  const { example, mask, keys } = DOCS[kind];
  const bad = error ?? docProblem(kind, value) ?? undefined;
  const done = !bad && docDone(kind, value);
  return (
    <SField id={id} label={label} hint={hint} error={bad} optional={optional}>
      <div className="relative">
        <SInput
          id={id}
          name={id}
          type={keys === "tel" ? "tel" : "text"}
          inputMode={keys}
          autoComplete="off"
          autoCapitalize={kind === "plate" ? "characters" : undefined}
          autoCorrect="off"
          spellCheck={false}
          placeholder={example}
          value={value}
          onChange={(ev) => {
            const el = ev.target;
            const next = mask(el.value);
            const caret = caretAfter(mask, el.value, el.selectionStart ?? el.value.length);
            // direto no campo: assim o React não leva o cursor para o fim quando a pessoa corrige no meio
            el.value = next;
            el.setSelectionRange(caret, caret);
            onChange(next);
          }}
          className="pr-11 tabular-nums tracking-[0.02em]"
          {...input}
          {...said(id, bad, hint)}
        />
        {/* mesma letra e mesmo recuo do campo: o que falta começa onde o digitado termina */}
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center whitespace-pre border-[1.5px] border-transparent px-3.5 text-[16px] tabular-nums tracking-[0.02em] text-fg-3" aria-hidden>
          <span className="invisible">{value}</span>
          <span className="tracking-[0.12em]">{docRest(kind, value)}</span>
        </span>
        <span className={cn("pointer-events-none absolute right-3 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-mint-deep text-card transition-[opacity,scale] duration-200", done ? "scale-100 opacity-100" : "scale-75 opacity-0")} data-certo={done || undefined} aria-hidden>
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      </div>
    </SField>
  );
}
