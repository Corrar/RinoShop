"use client";

import { Minus, Plus } from "lucide-react";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_VARIANT_QTY } from "@/lib/variants";

/* Quantas tem de cada tamanho e cor: o mesmo quadro no cadastro, em "Repor" e em "Novas peças" */

export const piecesText = (n: number) => (n === 1 ? "1 peça" : `${n} peças`);
const digits = (text: string, max: number) => Math.min(max, Number(text.replace(/\D/g, "").slice(0, 6)));

/** Número digitado: em branco vale zero, e tocar já seleciona para trocar */
const NumberInput = ({ value, onChange, label, className, max = MAX_VARIANT_QTY, ...rest }: { value: number | null; onChange: (n: number) => void; label: string; className?: string; max?: number; name?: string }) => (
  <input
    {...rest}
    aria-label={label}
    inputMode="numeric"
    autoComplete="off"
    placeholder="0"
    value={value ?? ""}
    onFocus={(e) => e.target.select()}
    onChange={(e) => onChange(digits(e.target.value, max))}
    className={cn("min-w-0 bg-transparent text-center text-[16px] font-semibold tabular-nums text-ink outline-none placeholder:text-fg-3", className)}
  />
);

export function Stepper({ value, onChange, label, max = MAX_VARIANT_QTY, name }: { value: number | null; onChange: (n: number) => void; label: string; max?: number; name?: string }) {
  const n = value ?? 0;
  const btn = "hit relative grid size-9 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-95 disabled:opacity-35 disabled:shadow-none [&_svg]:size-4";
  return (
    <span role="group" aria-label={label} className="inline-flex items-center rounded-full bg-sunken p-1 focus-within:ring-[1.5px] focus-within:ring-ink">
      <button type="button" aria-label={`Menos um: ${label}`} disabled={n <= 0} onClick={() => onChange(n - 1)} className={btn}>
        <Minus />
      </button>
      <NumberInput name={name} value={value} onChange={onChange} label={`Quantidade: ${label}`} max={max} className="-my-1 h-11 w-9" />
      <button type="button" aria-label={`Mais um: ${label}`} disabled={n >= max} onClick={() => onChange(n + 1)} className={btn}>
        <Plus />
      </button>
    </span>
  );
}

type Named = { id: string; name: string; price?: number };
/** As quantidades: uma linha por tamanho; com cor, um quadro por cor com os tamanhos lado a lado */
export function Units({ sizes, colors, qty, onQty }: { sizes: readonly Named[]; colors: readonly Named[]; /** null = a loja ainda não disse */ qty: (s: string, c: string) => number | null; onQty: (s: string, c: string, n: number) => void }) {
  if (!sizes.length || !colors.length) {
    const rows = sizes.length ? sizes.map((x) => ({ ...x, s: x.id, c: "" })) : colors.map((x) => ({ ...x, s: "", c: x.id }));
    const short = rows.every((r) => r.name.length <= 4 && !r.price);
    return (
      <ul className={cn("grid gap-x-5 gap-y-2", short && rows.length > 2 ? "grid-cols-2" : "grid-cols-1")}>
        {rows.map((r) => (
          <li key={r.id} className="flex min-w-0 items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[15px] font-semibold text-ink">
              {r.name}
              {r.price ? <span className="ml-1.5 text-[12.5px] font-normal text-fg-2">+ {money(r.price)}</span> : null}
            </span>
            <Stepper label={r.name} value={qty(r.s, r.c)} onChange={(n) => onQty(r.s, r.c, n)} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="grid gap-2.5">
      {colors.map((c) => {
        const counted = sizes.some((s) => qty(s.id, c.id) !== null);
        const total = sizes.reduce((n, s) => n + (qty(s.id, c.id) ?? 0), 0);
        return (
          <li key={c.id} className="rounded-[18px] bg-sunken/70 p-3">
            <p className="flex items-baseline justify-between gap-2 text-[14.5px] font-semibold text-ink">
              <span className="min-w-0 truncate">{c.name}</span>
              {counted && <span className="shrink-0 text-[12.5px] font-normal tabular-nums text-fg-2">{piecesText(total)}</span>}
            </p>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(50px,1fr))] gap-1.5">
              {sizes.map((s) => (
                <label key={s.id} className="grid min-w-0 gap-1 text-center text-[12.5px] font-semibold text-fg-2">
                  <span className="truncate">{s.name}</span>
                  <NumberInput
                    label={`${c.name}, ${s.name}`}
                    value={qty(s.id, c.id)}
                    onChange={(n) => onQty(s.id, c.id, n)}
                    className="h-11 w-full rounded-[12px] border border-line-2 bg-card focus:border-ink"
                  />
                </label>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
