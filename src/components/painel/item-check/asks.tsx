"use client";

import type { ReactNode } from "react";
import { answerOf } from "@/lib/item-check/live";
import { isMoreAsk, moreKey, packKey, type ItemAnswers, type ItemAsk, type ItemWrong } from "@/lib/item-check/types";
import { Price, Wrong } from "../charge/ui";
import { NamesField } from "./names-field";

const EXAMPLES: Record<string, string> = { Sabor: "Ex.: chocolate, morango", Cor: "Ex.: preto, branco", Tamanho: "Ex.: pequeno, médio, grande" };

/** O que só a loja sabe: preço à direita do texto, quantidades juntas debaixo de um título só, e a lista de nomes */
export function Asks({ verdict, answers, errors, onChange, idOf }: { verdict: Pick<ItemWrong, "fix" | "asks">; answers: ItemAnswers; errors: Record<string, string>; onChange: (key: string, v: string) => void; /** id do campo: a tela leva o foco ao primeiro que falta */ idOf: (key: string) => string }) {
  const { fix, asks } = verdict;
  const nameOf = (a: ItemAsk) => fix.packs?.find((p) => packKey(p.units) === a.key)?.name;
  const packs = asks.filter(nameOf);
  const grouped = packs.length > 1;

  const money = (a: ItemAsk, text: ReactNode, hint?: string) => (
    <div key={a.key} className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <div className="flex items-center gap-3">
        <label htmlFor={idOf(a.key)} className="min-w-0 flex-1 leading-snug">
          {text}
          {hint && <span className="mt-0.5 block text-[12.5px] text-fg-2">{hint}</span>}
        </label>
        <Price id={idOf(a.key)} name={idOf(a.key)} value={answerOf(a, answers)} onChange={(v) => onChange(a.key, v)} wrong={Boolean(errors[a.key])} className="w-[124px]" />
      </div>
      <Wrong>{errors[a.key]}</Wrong>
    </div>
  );

  return asks.map((a) => {
    if (grouped && nameOf(a)) {
      if (a !== packs[0]) return null;
      return (
        <div key="packs" role="group" aria-label="Quanto custa cada quantidade?" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <div className="leading-snug">
            <p className="text-[14px] font-semibold text-ink">Quanto custa cada quantidade?</p>
            {packs.every((p) => !p.required) && <p className="mt-0.5 text-[12.5px] text-fg-2">Deixe em branco a que você não vende.</p>}
          </div>
          {packs.map((p) =>
            money(
              p,
              <>
                <span className="sr-only">{p.label}</span>
                <span aria-hidden className="text-[14px] text-ink">
                  {nameOf(p)}
                </span>
                {!p.required && <span className="text-[14px] text-fg-2"> (opcional)</span>}
              </>,
            ),
          )}
        </div>
      );
    }
    const label = (
      <span className="text-[14px] font-semibold text-ink">
        {a.label}
        {!a.required && <span className="font-normal text-fg-2"> (opcional)</span>}
      </span>
    );
    if (a.kind === "money") return money(a, label, a.hint);
    const note = `${idOf(a.key)}-nota`;
    const more = isMoreAsk(a) ? fix.more?.find((_, n) => moreKey(n) === a.key) : undefined;
    const example = more?.paid ? "Ex.: morango 3,00" : EXAMPLES[(more ?? fix.flavors)?.title ?? ""];
    return (
      <div key={a.key} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <label htmlFor={idOf(a.key)} className="leading-snug">
          {label}
        </label>
        <NamesField id={idOf(a.key)} value={answerOf(a, answers)} onChange={(v) => onChange(a.key, v)} placeholder={example ?? "Escreva os nomes"} wrong={Boolean(errors[a.key])} describedBy={note} />
        {errors[a.key] ? <Wrong id={note}>{errors[a.key]}</Wrong> : a.hint && <p id={note} className="text-[12.5px] leading-snug text-fg-2">{a.hint}</p>}
      </div>
    );
  });
}
