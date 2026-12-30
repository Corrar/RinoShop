"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Field, Input } from "@/components/ui/field";
import { delta, num, readDecimal } from "@/lib/nutrition/format";
import { doubt, FIELDS, heightCm, type NumKey } from "@/lib/nutrition/form";

/** Pílulas na altura do toque */
export const TALL = "[&>button]:h-11 [&>button]:min-w-11";

/** Número com unidade. Embaixo: o anterior, a diferença e, se o valor for estranho, o pedido para conferir */
export function NumField({ name, label, value, was, age, error, onChange }: { name: NumKey; label?: string; value: string; was: number | null; age: number | null; error?: string[]; onChange: (v: string) => void }) {
  const { unit, label: own } = FIELDS[name];
  const typed = readDecimal(value);
  const now = typed !== null && name === "height" ? heightCm(typed) : typed;
  const warn = now === null ? null : doubt(name, now, was, age);
  return (
    <Field
      label={label ?? own}
      htmlFor={name}
      error={error}
      hint={
        (was !== null || warn) && (
          <span id={`${name}-nota`} className="tabular-nums">
            {was !== null && `Antes ${num(was, 1)}${now === null ? "" : ` (${delta(now, was, "")})`}`}
            {warn && (
              <span role="status" className="block font-medium text-amber-deep">
                {warn}
              </span>
            )}
          </span>
        )
      }
    >
      <div className="relative">
        <Input
          id={name}
          name={name}
          value={value}
          inputMode="decimal"
          autoComplete="off"
          maxLength={8}
          aria-invalid={error ? true : undefined}
          aria-describedby={was !== null || warn ? `${name}-nota` : undefined}
          className="pr-10 text-[16px] tabular-nums"
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
          onBlur={() => {
            if (name === "height" && typed !== null && now !== typed) onChange(String(now).replace(".", ","));
          }}
        />
        <span aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] text-fg-3">
          {unit}
        </span>
      </div>
    </Field>
  );
}

/** Parte recolhida do formulário. `errors`: a resposta do servidor quando há erro aqui dentro; cada uma nova abre a parte */
export function Fold({ title, start, errors, children }: { title: string; start: boolean; errors: object | null; children: ReactNode }) {
  const [open, setOpen] = useState(start);
  const [seen, setSeen] = useState(errors);
  if (seen !== errors) {
    setSeen(errors);
    if (errors) setOpen(true);
  }
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group rounded-[28px] bg-card shadow-float">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 text-[16px] font-semibold text-ink sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{title}</span>
        <ChevronDown className="size-5 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="grid gap-4 px-5 pb-5 sm:px-6">{children}</div>
    </details>
  );
}
