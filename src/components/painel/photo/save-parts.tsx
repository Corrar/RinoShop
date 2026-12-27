"use client";

import { PackagePlus, RefreshCw } from "lucide-react";
import { namesText, itemsText } from "@/lib/addons";
import type { GroupQuestion } from "@/lib/addon-import-server";
import type { LooseAddon } from "@/lib/addon-suspects";
import { money } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { Box } from "../addons/items-sheet";
import { Action, Actions, Window } from "../addons/window";
import { looseText } from "./texts";

/** Produtos que a loja tem soltos e que esta leitura mostra como adicionais. Só sai o que ficar marcado */
export function LooseList({ list, on, onMark, disabled }: { list: LooseAddon[]; on: (p: LooseAddon) => boolean; onMark: (ids: string[], out: boolean) => void; disabled: boolean }) {
  if (!list.length) return null;
  const n = list.filter(on).length;
  const { title, text } = looseText(list.length, n);
  return (
    <section aria-labelledby="produtos-soltos" data-loose className="overflow-hidden rounded-[24px] bg-card shadow-float">
      <div className="px-4 pb-3 pt-4">
        <h2 id="produtos-soltos" className="text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink">
          {title}
        </h2>
        <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{text}</p>
      </div>
      {list.length > 3 && (
        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 border-t border-line bg-sunken/40 px-4 py-2">
          <input type="checkbox" checked={n === list.length} disabled={disabled} onChange={() => onMark(list.map((p) => p.id), n < list.length)} className="peer sr-only" />
          <Box on={n === list.length} some={n > 0} />
          <span className="text-[15px] font-semibold text-ink">Tirar todos</span>
        </label>
      )}
      <ul className="max-h-[620px] divide-y divide-line overflow-y-auto border-t border-line">
        {list.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-[50px] cursor-pointer items-center gap-3 px-4 py-2">
              <input type="checkbox" checked={on(p)} disabled={disabled} onChange={(e) => onMark([p.id], e.target.checked)} className="peer sr-only" />
              <Box on={on(p)} />
              <span className="min-w-0 flex-1 text-[15px] font-medium leading-tight text-ink [overflow-wrap:anywhere]">{p.name}</span>
              <span className="shrink-0 text-[14px] tabular-nums text-fg-2">{money(p.price)}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A loja já tem um grupo com esse nome e outros preços: uma pergunta por grupo */
export function GroupAsk({ ask, label = ask.name, at, of, onAnswer, onClose }: { ask: GroupQuestion; /** o grupo desta lista, como no cartão dele */ label?: string; /** "1 de 2" */ at: number; of: number; onAnswer: (into: "shop" | "new") => void; onClose: () => void }) {
  const { prices, added, stay } = ask.change;
  return (
    <Window title={`${of > 1 ? `${at} de ${of}: a` : "A"} loja já tem “${ask.name}”`} note={`${ask.items ? `Usado em ${itemsText(ask.items)}. ` : ""}${normalize(label) === normalize(ask.name) ? "Esta foto" : `Na foto, “${label}”`} mostra diferente:`} onClose={onClose}>
      <ul className="grid gap-1.5 rounded-[20px] bg-card px-4 py-3.5 text-[14.5px] leading-snug shadow-float">
        {prices.map((p) => (
          <li key={p.name} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-ink [overflow-wrap:anywhere]">{p.name}</span>
            <span className="shrink-0 tabular-nums">
              <s className="text-fg-3">{money(p.from)}</s> <b className="font-semibold text-ink">{money(p.to)}</b>
            </span>
          </li>
        ))}
        {added.map((c) => (
          <li key={c.name} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-ink [overflow-wrap:anywhere]">
              {c.name} <span className="text-[12.5px] font-semibold text-mint-deep">novo</span>
            </span>
            <span className="shrink-0 tabular-nums text-ink">{money(c.price ?? 0)}</span>
          </li>
        ))}
        {stay.length > 0 && <li className="text-[13px] text-fg-2">{namesText(stay)} {stay.length === 1 ? "continua" : "continuam"} como hoje.</li>}
      </ul>
      <Actions>
        <Action icon={<RefreshCw />} label="Atualizar o que já existe" hint={ask.items ? `Muda ${ask.items === 1 ? "no item que já usa" : `nos ${ask.items} itens que já usam`} e nos desta lista` : "Vale nos itens desta lista"} onClick={() => onAnswer("shop")} />
        <Action icon={<PackagePlus />} label="Criar outro, só para esta lista" hint="O de hoje não muda" onClick={() => onAnswer("new")} />
      </Actions>
    </Window>
  );
}
