"use client";

import { useId, useState, type ComponentProps } from "react";
import { Minus, Plus, Users } from "lucide-react";
import { money } from "@/lib/format";
import { UNIT, amountInput, amountText, maxAmount, parseAmount, servesText, snapAmount, type Measure } from "@/lib/measure";
import { cn } from "@/lib/utils";
import { aboutNote, choicePriceText, groupHint, groupTitle, packLine, tierRows, totalNote, type Bill } from "./by-amount";
import { GroupCard, OptionGroupBlock } from "./sheet-fields";
import type { MenuProduct } from "./types";

/* Partes da ficha do item por quantidade, por kg (ou medida) e com preço por sabor */

/** Um grupo de escolhas com o preço cheio de cada sabor ou quantidade no lugar do "+ R$" */
export function ChoiceGroup({ item: p, packId, ...block }: { item: MenuProduct; /** quantidade escolhida: o preço do sabor depende dela */ packId: string | null } & ComponentProps<typeof OptionGroupBlock>) {
  const g = block.group;
  return (
    <OptionGroupBlock
      {...block}
      title={groupTitle(g)}
      hint={groupHint(p, g, packId)}
      sections={tierRows(p, g, packId)}
      line={(c) => ({ price: choicePriceText(p, g, c, packId), about: g.role === "pack" ? packLine(p, c) : "" })}
    />
  );
}

/** "Quantos quilos?": − e + no passo da loja; o número também aceita digitar */
export function AmountPicker({ measure: m, value, onChange, disabled }: { measure: Measure; value: number; onChange: (amount: number) => void; disabled: boolean }) {
  const titleId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [fixed, setFixed] = useState(false);
  const serves = servesText(m, value);
  const typed = draft ?? amountInput(m.unit, value);
  const word = amountText(m.unit, value).replace(/^\S+\s/, "");
  const move = (to: number) => {
    setDraft(null);
    setFixed(false);
    onChange(to);
  };
  const round = "grid size-11 shrink-0 place-items-center rounded-full transition-[opacity,transform] active:scale-90 disabled:opacity-40";
  return (
    <GroupCard title={UNIT[m.unit].ask} hint={`Mínimo de ${amountText(m.unit, m.min)}`} titleId={titleId} collapsible={false}>
      <div className="flex items-center justify-between gap-3 px-4 py-4">
        <div className="min-w-0">
          <label className="flex items-baseline gap-1.5 text-[22px] font-bold tabular-nums leading-tight text-ink">
            <span className="sr-only">{UNIT[m.unit].ask}</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              value={typed}
              disabled={disabled}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                const t = e.target.value.slice(0, 8);
                setDraft(t);
                const read = parseAmount(m.unit, t);
                if (read != null) onChange(snapAmount(m, read));
              }}
              onBlur={() => {
                // saiu do campo: fica o valor que a loja vende, e o aviso quando não é o digitado
                setFixed(draft != null && draft.trim() !== "" && parseAmount(m.unit, draft) !== value);
                setDraft(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              // à direita: a vírgula é mais estreita que um número, e a sobra afastaria o "kg"
              style={{ width: `calc(${Math.max(1, typed.length)}ch + 2px)` }}
              className="min-w-0 max-w-[7ch] rounded-none text-right border-b border-dashed border-line-2 bg-transparent p-0 font-bold tabular-nums text-ink outline-none focus:border-solid focus:border-ink"
            />
            <span aria-hidden>{word}</span>
          </label>
          {serves && (
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-fg-2">
              <Users className="size-4 shrink-0" strokeWidth={2} aria-hidden /> {serves}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button type="button" aria-label="Diminuir" disabled={disabled || value <= m.min} onClick={() => move(snapAmount(m, value - m.step))} className={cn(round, "border-[1.5px] border-line-2 text-ink")}>
            <Minus className="size-5" strokeWidth={2.4} />
          </button>
          <button type="button" aria-label="Aumentar" disabled={disabled || value >= maxAmount(m)} onClick={() => move(snapAmount(m, value + m.step))} className={cn(round, "bg-ink text-on-ink")}>
            <Plus className="size-5" strokeWidth={2.4} />
          </button>
        </div>
      </div>
      {fixed && (
        <p className="px-4 pb-3.5 text-[13px] leading-snug text-fg-2">
          Ajustamos para {amountText(m.unit, value)}: a loja vende de {amountText(m.unit, m.step)} em {amountText(m.unit, m.step)}.
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {[amountText(m.unit, value), serves].filter(Boolean).join(". ")}
      </p>
    </GroupCard>
  );
}

/** A conta aberta em partes; `bill` null = o item é só peso e preço, e basta avisar que o valor é aproximado */
export function BillBox({ name, measure: m, bill }: { name: string; measure: Measure; bill: Bill | null }) {
  const box = cn("mx-4 mt-3 rounded-[16px] px-4 py-3.5 text-[13px] leading-snug text-fg sm:mx-6", m.weigh ? "bg-amber-soft" : "bg-bone");
  if (!bill)
    return m.weigh ? (
      <p className={box}>
        <b className="font-semibold text-ink">Valor aproximado.</b> {aboutNote(name, m.unit)}
      </p>
    ) : null;
  const row = "flex items-baseline justify-between gap-3 tabular-nums";
  return (
    <div className={box}>
      <dl className="grid gap-1">
        {bill.rows.map((r, i) => (
          <div key={i} className={row}>
            <dt className="min-w-0 break-words">{r.label}</dt>
            <dd className="shrink-0">{money(r.value)}</dd>
          </div>
        ))}
        <div className={cn(row, "font-bold text-ink")}>
          <dt>{m.weigh ? "Valor aproximado" : "Total"}</dt>
          <dd className="shrink-0">{money(bill.total)}</dd>
        </div>
      </dl>
      {m.weigh && <p className="mt-1.5">{totalNote(name, m.unit)}</p>}
    </div>
  );
}
