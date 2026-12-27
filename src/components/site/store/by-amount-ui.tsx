"use client";

import { useId, useState } from "react";
import { Minus, Plus, Users } from "lucide-react";
import type { OptionChoice, OptionGroup } from "@/lib/cart";
import { money } from "@/lib/format";
import { UNIT, amountInput, amountText, maxAmount, parseAmount, servesText, snapAmount, type Measure } from "@/lib/measure";
import { durationText } from "@/lib/service-questions";
import { cn } from "@/lib/utils";
import { aboutNote, choicePriceText, groupHint, groupTitle, packLine, tierRows, totalNote, type Bill } from "./by-amount";
import type { MenuProduct } from "./types";

/* Partes da ficha do item por quantidade, por kg (ou medida) e com preço por sabor */

function Band({ title, hint, error, titleId, children }: { title: string; hint: string; error?: boolean; titleId?: string; children?: React.ReactNode }) {
  return (
    <span className="flex w-full items-center justify-between gap-3 bg-sunken px-4 py-2 sm:px-7 sm:py-3">
      <span className="min-w-0">
        <span id={titleId} className="block text-[14px] sm:text-[15px] font-semibold text-ink">
          {title}
        </span>
        <span className={cn("block text-[12px] sm:text-[12.5px]", error ? "font-semibold text-coral" : "text-fg-2")}>{error ? "Escolha para continuar" : hint}</span>
      </span>
      {children}
    </span>
  );
}

/** Um grupo de escolhas com o preço de cada uma à direita; quantidade com sabor vira dois cartões lado a lado */
export function ChoiceGroup({
  item: p,
  group: g,
  packId,
  selected,
  onToggle,
  timed,
  disabled,
  error,
}: {
  item: MenuProduct;
  group: OptionGroup;
  /** quantidade escolhida: o preço do sabor depende dela */
  packId: string | null;
  selected: string[];
  onToggle: (choiceId: string) => void;
  /** serviço com duração: mostra o tempo que cada opção soma */
  timed: boolean;
  disabled: boolean;
  error: boolean;
}) {
  const name = useId();
  const single = g.max === 1;
  // "Topo de bolo" (opcional, no máximo 1) é uma caixa para marcar; bolinha é para o que tem de escolher
  const box = !single || g.min === 0;
  const full = !single && selected.length >= g.max;
  const input = (c: OptionChoice, className: string) => {
    const on = selected.includes(c.id);
    return (
      <input
        type={box ? "checkbox" : "radio"}
        name={name}
        checked={on}
        disabled={disabled || (full && !on)}
        onChange={() => onToggle(c.id)}
        className={className}
      />
    );
  };
  // com sabor, a quantidade é curta e não tem preço próprio
  const cards = g.role === "pack" && p.options.some((x) => x.role === "flavor");

  return (
    <fieldset data-group={g.id} className="min-w-0">
      <legend className="block w-full p-0">
        <Band title={groupTitle(g)} hint={groupHint(p, g, packId)} error={error} />
      </legend>
      {cards ? (
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 px-4 py-3 sm:px-7">
          {g.choices.map((c) => {
            const on = selected.includes(c.id);
            const line = packLine(p, c);
            return (
              <label
                key={c.id}
                className={cn(
                  "relative flex cursor-pointer flex-col items-center justify-center rounded-[16px] border-[1.5px] px-2 py-2.5 text-center text-[14px] font-semibold text-ink transition-colors",
                  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
                  on ? "border-ink" : "border-line-2",
                  disabled && "cursor-not-allowed opacity-50",
                )}
              >
                {input(c, "sr-only")}
                <span className="max-w-full break-words">{c.name}</span>
                {line && <span className="block text-[12px] font-normal text-fg-2">{line}</span>}
              </label>
            );
          })}
        </div>
      ) : (
        tierRows(p, g, packId).map((tier, i) => (
          <div key={i}>
            {tier.name && (
              <p className="flex items-baseline justify-between gap-3 px-4 pb-0.5 pt-3 text-[13px] font-semibold text-fg-2 sm:px-7">
                <span className="min-w-0 break-words">{tier.name}</span>
                <span className="shrink-0 tabular-nums text-ink">{tier.price}</span>
              </p>
            )}
            <ul className="divide-y divide-line px-4 sm:px-7">
              {tier.choices.map((c) => {
                const price = choicePriceText(p, g, c, packId);
                const sub = [g.role === "pack" ? packLine(p, c) : "", timed && c.minutes ? `+ ${durationText(c.minutes).replace("≈ ", "")}` : ""].filter(Boolean).join(" · ");
                const pack = g.role === "pack";
                return (
                  <li key={c.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-3",
                        pack ? "py-3.5" : "py-3",
                        (disabled || (full && !selected.includes(c.id))) && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={cn("block break-words text-[14px] sm:text-[14.5px] text-ink", pack && "text-[14.5px] font-semibold")}>{c.name}</span>
                        {sub && <span className="block text-[12.5px] tabular-nums text-fg-2">{sub}</span>}
                      </span>
                      {price && (
                        // com grupo de preço, o valor já está no título dele: aqui só para o leitor de tela
                        <span className={cn(tier.name ? "sr-only" : "max-w-[50%] shrink-0 text-right tabular-nums", pack ? "text-[14.5px] font-bold text-ink" : g.role === "flavor" ? "text-[13.5px] sm:text-[14px] font-bold text-ink" : "text-[13px] text-fg-2")}>
                          {price}
                        </span>
                      )}
                      {input(c, cn("size-5 shrink-0 accent-coral", box ? "rounded-[5px]" : "rounded-full"))}
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </fieldset>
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
  const round = "grid size-11 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-40";
  return (
    <div role="group" aria-labelledby={titleId}>
      <Band title={UNIT[m.unit].ask} hint={`Mínimo de ${amountText(m.unit, m.min)}`} titleId={titleId} />
      <div className="flex items-center justify-between gap-3 px-4 pt-3 sm:px-7">
        <div className="min-w-0">
          <label className="flex items-baseline gap-1.5 text-[22px] sm:text-[24px] font-bold tabular-nums leading-tight text-ink">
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
            <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] sm:text-[13px] text-fg-2">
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
        <p className="px-4 pt-2 text-[12.5px] text-fg-2 sm:px-7">
          Ajustamos para {amountText(m.unit, value)}: a loja vende de {amountText(m.unit, m.step)} em {amountText(m.unit, m.step)}.
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {[amountText(m.unit, value), serves].filter(Boolean).join(". ")}
      </p>
    </div>
  );
}

/** A conta aberta em partes; `bill` null = o item é só peso e preço, e basta avisar que o valor é aproximado */
export function BillBox({ name, measure: m, bill }: { name: string; measure: Measure; bill: Bill | null }) {
  const box = cn("mx-4 mt-3 rounded-[14px] p-3 text-[12.5px] sm:mx-7 sm:text-[13px] leading-snug text-fg", m.weigh ? "bg-amber-soft" : "bg-sunken/70");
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
