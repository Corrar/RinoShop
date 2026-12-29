"use client";

import { answerOf } from "@/lib/item-check/live";
import type { ItemAnswers, ItemAsk } from "@/lib/item-check/types";
import type { GuideItem } from "@/lib/store-guide/types";
import { Price, Wrong } from "../charge/ui";

/** O preço de cada tamanho ou sabor, um por linha, no mesmo desenho das quantidades (item-check/asks.tsx) */
export function OptionPrices({ item, asks, answers, errors, onChange, idOf }: { item: GuideItem; asks: readonly ItemAsk[]; answers: ItemAnswers; errors: Record<string, string>; onChange: (key: string, v: string) => void; idOf: (key: string) => string }) {
  const { title, items } = item.fix.flavors!;
  const heading = `Quanto custa cada ${title.toLocaleLowerCase("pt-BR")}?`;
  return (
    <div role="group" aria-label={heading} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <p className="text-[14px] font-semibold leading-snug text-ink">{heading}</p>
      {asks.map((a, n) => (
        <div key={a.key} className="grid grid-cols-[minmax(0,1fr)] gap-1">
          <div className="flex items-center gap-3">
            <label htmlFor={idOf(a.key)} className="min-w-0 flex-1 text-[14px] leading-snug text-ink [overflow-wrap:anywhere]">
              <span className="sr-only">{a.label}</span>
              <span aria-hidden>{items[n].name}</span>
            </label>
            <Price id={idOf(a.key)} name={idOf(a.key)} value={answerOf(a, answers)} onChange={(v) => onChange(a.key, v)} wrong={Boolean(errors[a.key])} className="w-[124px]" />
          </div>
          <Wrong>{errors[a.key]}</Wrong>
        </div>
      ))}
    </div>
  );
}
