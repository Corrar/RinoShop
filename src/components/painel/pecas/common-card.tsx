"use client";

import { useState } from "react";
import { MoneyInput } from "@/components/painel/fields";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { MAX_MONEY_CENTS } from "@/lib/format";
import { usualFor, type Usual } from "@/lib/piece-agent/usual";
import { typedMoneyError } from "@/lib/typed-money";
import { ONE_SIZE, toggleSize } from "./grid";
import { SectionField } from "./section-field";
import { SizePicker } from "./size-picker";
import type { Common } from "./work";

const NONE: readonly Usual[] = [];
const names = new Intl.ListFormat("pt-BR");
/** "Usar P, M e G" */
const usualText = (sizes: Usual["sizes"]) => `Usar ${sizes[0].id === ONE_SIZE ? "tamanho único" : names.format(sizes.map((s) => s.name))}`;

/** O que vale para todas as peças, menos no que a pessoa mudar dentro de cada uma */
export function CommonCard({ common, sections, usual = NONE, placed = false, categorySlug, onChange }: { common: Common; sections: readonly string[]; /** os tamanhos de costume de cada seção */ usual?: readonly Usual[]; /** cada peça já tem a sua seção: a daqui não é pendência */ placed?: boolean; categorySlug: string; onChange: (patch: Partial<Common>) => void }) {
  const [used, setUsed] = useState(false);
  const habit = !used && !common.sizes.length && common.section.trim() ? usualFor(usual, common.section) : null;
  return (
    <Card id="igual-para-todas" className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-3.5 p-4">
      <h2 className="text-[17px] font-bold tracking-[-0.01em] text-ink">Igual para todas</h2>
      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3">
        <SectionField value={common.section} sections={sections} empty={placed ? "Já preenchida" : undefined} onChange={(section) => onChange({ section })} />
        <Field label="Preço" htmlFor="preco-de-todas" error={typedMoneyError(common.price, MAX_MONEY_CENTS)}>
          <MoneyInput id="preco-de-todas" className="[&_input]:text-[16px]" value={common.price} onChange={(e) => onChange({ price: e.target.value })} />
        </Field>
      </div>
      {/* a chave: depois do toque, abre na numeração dos tamanhos marcados */}
      <SizePicker key={`${categorySlug}${used}`} sizes={common.sizes} section={common.section} categorySlug={categorySlug} onTap={(list) => onChange({ sizes: list.reduce(toggleSize, common.sizes) })} />
      {habit && habit.sizes.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setUsed(true);
            onChange({ sizes: habit.sizes.reduce(toggleSize, []) });
          }}
          className="min-h-11 justify-self-start rounded-full bg-sunken px-4 py-2 text-left text-[14.5px] font-semibold text-ink hover:bg-hover"
        >
          {usualText(habit.sizes)}
        </button>
      )}
    </Card>
  );
}
