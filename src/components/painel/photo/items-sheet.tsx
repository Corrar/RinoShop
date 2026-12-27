"use client";

import { useMemo, useState } from "react";
import { MAX_OPTION_GROUPS } from "@/lib/cart";
import { itemsText } from "@/lib/addons";
import type { PhotoGroup } from "@/lib/product-photo/groups";
import type { PhotoRow } from "@/lib/product-photo/rows";
import { cn, normalize } from "@/lib/utils";
import { Box } from "../addons/items-sheet";
import { Window, dark } from "../addons/window";
import { groupRows } from "../photo-groups";
import { rowPrice } from "./work";

/** Item que a loja já tem e que a lista não atualiza */
export type ShopItem = { id: string; name: string; section: string };
type Line = { key: string; name: string; section: string; full?: boolean };

/** Em quais itens o grupo vale: por seção, com "marcar todos" */
export function ItemsSheet({ group, at, rows, shop, chosen: before, onSave, onClose }: { group: PhotoGroup; /** "Grupo 1 de 2" */ at?: string; rows: readonly PhotoRow[]; shop: readonly ShopItem[]; /** chaves das linhas e ids da loja */ chosen: string[]; onSave: (rows: string[], shop: string[]) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState(() => new Set(before));
  // foto só com adicionais: a lista não tem item, e eles valem no que a loja já vende
  const [more, setMore] = useState(() => !rows.length || shop.some((p) => before.includes(p.id)));
  // sem nome ou com nome repetido: o preço diz qual é
  const label = (r: PhotoRow) => (!r.name.trim() || rows.some((x) => x !== r && normalize(x.name) === normalize(r.name)) ? `${r.name.trim() || "Sem nome"}, ${rowPrice(r).text}` : r.name);
  const mine = groupRows(rows.map((r): Line => ({ key: r.key, name: label(r), section: r.section, full: (r.groups?.length ?? 0) >= MAX_OPTION_GROUPS && !r.groups?.includes(group.key) })));
  const theirs = useMemo(() => groupRows(shop.map((p): Line => ({ key: p.id, name: p.name, section: p.section }))), [shop]);
  const mark = (list: Line[], on: boolean) =>
    setChosen((c) => {
      const n = new Set(c);
      for (const p of list) {
        if (on && !p.full) n.add(p.key);
        else n.delete(p.key);
      }
      return n;
    });
  const part = (sections: [string, Line[]][]) =>
    sections.map(([section, list]) => {
      const free = list.filter((p) => !p.full);
      const on = free.filter((p) => chosen.has(p.key)).length;
      const all = free.length > 0 && on === free.length;
      return (
        <section key={section} aria-label={section} className="overflow-hidden rounded-[22px] bg-card shadow-float">
          <label className="flex min-h-[52px] cursor-pointer items-center gap-3 border-b border-line bg-sunken/40 px-3.5 py-2">
            <input type="checkbox" checked={all} disabled={!free.length} onChange={() => mark(free, !all)} aria-label={`Todos de ${section}`} className="peer sr-only" />
            <Box on={all} some={on > 0} off={!free.length} />
            <span className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-ink">{section}</span>
            <span className="shrink-0 text-[13px] tabular-nums text-fg-2">{on ? `${on} de ${list.length}` : "Marcar todos"}</span>
          </label>
          <ul className="divide-y divide-line">
            {list.map((p) => (
              <li key={p.key}>
                <label className={cn("flex min-h-[50px] items-center gap-3 px-3.5 py-2", p.full ? "cursor-not-allowed" : "cursor-pointer")}>
                  <input type="checkbox" checked={chosen.has(p.key)} disabled={p.full} onChange={(e) => mark([p], e.target.checked)} className="peer sr-only" />
                  <Box on={chosen.has(p.key)} off={p.full} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className={cn("text-[15px] font-medium [overflow-wrap:anywhere]", p.full ? "text-fg-2" : "text-ink")}>{p.name}</span>
                    {p.full && <span className="block text-[12.5px] text-fg-2">Já tem {MAX_OPTION_GROUPS} grupos, o máximo por item</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      );
    });
  return (
    <Window
      title={`Em quais itens vale “${group.name}”?`}
      note={at}
      onClose={onClose}
      footer={
        <button type="button" onClick={() => onSave(rows.filter((r) => chosen.has(r.key)).map((r) => r.key), shop.filter((p) => chosen.has(p.id)).map((p) => p.id))} className={cn(dark, "flex-1")}>
          {chosen.size ? `Vale em ${itemsText(chosen.size)}` : "Deixar sem item"}
        </button>
      }
    >
      {part(mine)}
      {shop.length > 0 &&
        (more ? (
          <>
            <h3 className="px-1 pt-1 text-[15.5px] font-semibold text-ink">Já estão na loja</h3>
            {part(theirs)}
          </>
        ) : (
          <button type="button" onClick={() => setMore(true)} className="min-h-11 rounded-full px-1 text-left text-[14.5px] font-semibold text-ink underline underline-offset-4">
            Mostrar também {shop.length === 1 ? "o item que já está" : `os ${shop.length} itens que já estão`} na loja
          </button>
        ))}
    </Window>
  );
}
