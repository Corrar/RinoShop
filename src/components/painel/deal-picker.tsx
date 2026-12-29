"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { glue } from "@/components/site/store/deal-view";
import { GlassTabs } from "@/components/ui/glass";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Box } from "./addons/items-sheet";
import { Alert, chip } from "./deal-discount";
import { findItems } from "./deal-shapes";
import type { DealItem } from "./deal-utils";

export type DealFormItem = DealItem & { imageUrl: string | null; emoji: string };

/** Celular estreito: "Escolher itens" não cabe ao lado das outras duas */
const ITEMS = (
  <>
    <span className="max-[380px]:hidden">Escolher itens</span>
    <span className="min-[380.02px]:hidden">Itens</span>
  </>
);
const TAB = { ALL: "Loja toda", SECTIONS: "Uma seção", ITEMS, SAME: "O mesmo" };

type Part = { scope: string; sections: string[]; productIds: string[] };

/** Loja toda, seções ou itens um a um. O mesmo seletor para o que o cliente compra e para o que ele leva */
export function PartPicker<S extends keyof typeof TAB>({ label, scopes, value, onChange, names, items, gone }: { label: string; scopes: readonly S[]; value: Part; onChange: (next: { scope?: S; sections?: string[]; productIds?: string[] }) => void; names: string[]; items: DealFormItem[]; /** o que estava escolhido saiu da loja */ gone: string | null }) {
  const { scope, sections, productIds } = value;
  return (
    <>
      <GlassTabs kind="radio" fill label={label} value={scope || null} onSelect={(k) => onChange({ scope: k as S })} items={scopes.map((key) => ({ key, label: TAB[key] }))} />
      {gone && <Alert>{gone}</Alert>}
      {scope === "SECTIONS" &&
        (names.length ? (
          <div role="group" aria-label="Seções" className="flex flex-wrap gap-1.5">
            {names.map((s) => {
              const on = sections.includes(s);
              return (
                <button key={s} type="button" aria-pressed={on} onClick={() => onChange({ sections: on ? sections.filter((x) => x !== s) : [...sections, s] })} className={cn(chip(on), "max-w-full truncate px-4")}>
                  {s}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[14px] text-fg-2">Seu cardápio ainda não tem seções.</p>
        ))}
      {scope === "ITEMS" && <ItemPicker items={items} chosen={productIds} onChange={(ids) => onChange({ productIds: ids })} />}
    </>
  );
}

/** Lista da loja com busca; o que já estava escolhido vem primeiro */
function ItemPicker({ items, chosen, onChange }: { items: DealFormItem[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  // a ordem é a de quando a lista abriu: marcar não faz o item pular de lugar
  const [first] = useState(() => new Set(chosen));
  const shown = findItems(items, q).sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)));
  if (!items.length) return <p className="text-[14px] text-fg-2">Sua loja ainda não tem item com preço.</p>;
  // buscou "suco": marca de uma vez os que estão em seções diferentes
  const all = shown.every((p) => chosen.includes(p.id));
  const ids = new Set(shown.map((p) => p.id));
  const count = items.filter((i) => chosen.includes(i.id)).length;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">
      {items.length > 8 && (
        <label className="flex h-12 items-center gap-2.5 rounded-full bg-sunken px-4 focus-within:ring-[1.5px] focus-within:ring-ink">
          <Search className="size-[18px] shrink-0 text-fg-3" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Buscar item ou seção" aria-label="Buscar item ou seção" className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-fg-3" />
        </label>
      )}
      <ul className="-mx-1 max-h-[336px] divide-y divide-line overflow-y-auto px-1">
        {shown.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <li key={p.id}>
              <label className="flex min-h-[56px] cursor-pointer items-center gap-3 py-2">
                <input type="checkbox" checked={on} onChange={() => onChange(on ? chosen.filter((id) => id !== p.id) : [...chosen, p.id])} className="peer sr-only" />
                <Box on={on} />
                <ItemArt name="" imageUrl={p.imageUrl} emoji={p.emoji} rounded="rounded-[10px]" className="size-10 shrink-0" sizes="40px" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="line-clamp-2 text-[15px] font-medium text-ink">{glue(p.name)}</span>
                  <span className="block truncate text-[13px] text-fg-2">{p.section}</span>
                </span>
                <span className="shrink-0 text-[14px] tabular-nums text-fg-2">{money(p.price)}</span>
              </label>
            </li>
          );
        })}
        {!shown.length && <li className="py-4 text-[14px] text-fg-2">Nenhum item com “{q.trim()}”.</li>}
      </ul>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p aria-live="polite" className="text-[13px] font-medium text-fg-2">
          {count ? `${count} de ${items.length} escolhidos` : "Nenhum escolhido"}
        </p>
        {q.trim() && shown.length > 1 && (
          <button type="button" onClick={() => onChange(all ? chosen.filter((id) => !ids.has(id)) : [...new Set([...chosen, ...ids])])} className="h-11 shrink-0 rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-raised">
            {all ? "Desmarcar" : "Marcar"} os {shown.length}
          </button>
        )}
      </div>
    </div>
  );
}
