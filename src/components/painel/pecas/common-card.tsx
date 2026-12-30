"use client";

import { MoneyInput } from "@/components/painel/fields";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { MAX_MONEY_CENTS } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import { toggleSize } from "./grid";
import { SectionField } from "./section-field";
import { SizePicker } from "./size-picker";
import type { Common } from "./work";

/** O que vale para todas as peças, menos no que a pessoa mudar dentro de cada uma */
export function CommonCard({ common, sections, categorySlug, onChange }: { common: Common; sections: readonly string[]; categorySlug: string; onChange: (patch: Partial<Common>) => void }) {
  return (
    <Card id="igual-para-todas" className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-3.5 p-4">
      <h2 className="text-[17px] font-bold tracking-[-0.01em] text-ink">Igual para todas</h2>
      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3">
        <SectionField value={common.section} sections={sections} onChange={(section) => onChange({ section })} />
        <Field label="Preço" htmlFor="preco-de-todas" error={typedMoneyError(common.price, MAX_MONEY_CENTS)}>
          <MoneyInput id="preco-de-todas" className="[&_input]:text-[16px]" value={common.price} onChange={(e) => onChange({ price: e.target.value })} />
        </Field>
      </div>
      <SizePicker key={categorySlug} sizes={common.sizes} section={common.section} categorySlug={categorySlug} onTap={(list) => onChange({ sizes: list.reduce(toggleSize, common.sizes) })} />
    </Card>
  );
}
