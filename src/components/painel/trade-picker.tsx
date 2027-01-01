"use client";

import type { TradeChoice } from "@/lib/store-save";
import { cleanTrade, NO_TRADE, TRADES } from "@/lib/trade-kits";
import { PACKS, tradeFits, tradeLabel, type TradeKey } from "@/lib/trade-packs";
import { Field, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";

const OPTIONS: readonly { id: NonNullable<TradeChoice>; label: string }[] = [...TRADES, { id: NO_TRADE, label: "Outra" }];

export function TradePicker({ value, onChange, label }: { value: TradeChoice; onChange: (v: NonNullable<TradeChoice>) => void; label: string }) {
  return (
    <div className="grid gap-2">
      <p id="trade-label" className="flex items-baseline gap-1.5 text-[14px] font-semibold text-ink">
        {label} <span className="text-[13px] font-normal text-fg-2">opcional</span>
      </p>
      <input type="hidden" name="trade" value={value ?? ""} />
      <div role="radiogroup" aria-labelledby="trade-label" className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border-[1.5px] px-4 text-[14.5px] font-semibold transition-colors focus-visible:ring-4 focus-visible:ring-ink/10",
              value === o.id ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg-2 hover:border-fg-3",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const byName = (Object.keys(PACKS) as TradeKey[]).sort((a, b) => tradeLabel(a).localeCompare(tradeLabel(b), "pt-BR"));

/** A loja já disse uma profissão que não é das quatro (barbeiro, eletricista ou "Outra")? A troca é por uma lista só com as que servem para a categoria */
export const picksFromList = (saved: TradeChoice): boolean => saved !== null && !cleanTrade(saved);

export function TradeSelect({ value, onChange, slug }: { value: TradeChoice; onChange: (v: NonNullable<TradeChoice>) => void; slug: string | undefined }) {
  const options = byName.filter((k) => k === value || tradeFits(k, [slug]));
  return (
    <Field label="Profissão" htmlFor="trade">
      <Select id="trade" name="trade" value={value ?? ""} onChange={(e) => onChange(e.target.value as NonNullable<TradeChoice>)}>
        {/* ninguém escolheu ainda: salvar assim não grava profissão */}
        {value === null && <option value="">Escolha</option>}
        {options.map((k) => (
          <option key={k} value={k}>
            {tradeLabel(k)}
          </option>
        ))}
        <option value={NO_TRADE}>Outra</option>
      </Select>
    </Field>
  );
}
