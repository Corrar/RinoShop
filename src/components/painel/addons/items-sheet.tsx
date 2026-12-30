"use client";

import { useMemo, useState } from "react";
import { Check, Layers2, Loader2, Minus, Search, Unlink } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { itemsText, namesText, sameName } from "@/lib/addons";
import type { AddonItem, AddonView } from "@/lib/addons-server";
import { groupBySection } from "@/lib/menu-order";
import { cn, normalize } from "@/lib/utils";
import { Action, Actions, Window, dark } from "./window";

export type BoardItem = AddonItem & { emoji: string; sortOrder: number };
/** O que foi marcado e desmarcado, ainda sem salvar */
export type Marks = { add: string[]; remove: string[] };

/** O item tem um grupo de mesmo nome só dele: ligar o da loja somaria dois iguais */
export const hasOwn = (p: BoardItem, g: Pick<AddonView, "id" | "name">) => p.own.some((o) => o.id === g.id || sameName(o.name, g.name));

/** O que o item já tem com o nome deste grupo: um só dele, outro da loja ou a pergunta que muda o preço (essa não se troca aqui) */
export function twinOf(p: BoardItem, g: Pick<AddonView, "id" | "name">, groups: readonly AddonView[]): "own" | "shared" | "priced" | null {
  if (p.priced.some((n) => sameName(n, g.name))) return "priced";
  if (hasOwn(p, g)) return "own";
  return groups.some((x) => x.id !== g.id && sameName(x.name, g.name) && x.productIds.includes(p.id)) ? "shared" : null;
}

const twinTitle = (list: readonly BoardItem[], own: boolean, name: string) =>
  list.length === 1 ? `${list[0].name} já tem ${own ? `“${name}” só dele` : `outro “${name}”`}` : `${itemsText(list.length)} já têm ${own ? `“${name}” só deles` : `outro “${name}”`}`;

/** Quadradinho de marcar; `some` = só uma parte da seção */
export const Box = ({ on, some, off }: { on: boolean; some?: boolean; off?: boolean }) => (
  <span
    aria-hidden
    className={cn(
      "grid size-6 shrink-0 place-items-center rounded-[8px] border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2",
      on || some ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card",
      off && "opacity-35",
    )}
  >
    {on ? <Check className="size-4" strokeWidth={3} /> : some ? <Minus className="size-4" strokeWidth={3} /> : null}
  </span>
);

/** Em quais itens o grupo vale: por seção, com "marcar a seção inteira" e busca. Manda só o que mudou */
export function ItemsSheet({ group, groups, products, marks, onSave, onClose, fresh }: { group: AddonView; /** todos os da loja: outro com o mesmo nome também repetiria a pergunta */ groups: readonly AddonView[]; products: BoardItem[]; /** fechou sem salvar: continua de onde parou */ marks?: Marks; onSave: (add: string[], remove: string[], swap: string[]) => Promise<boolean>; /** com o que ficou sem salvar */ onClose: (left: Marks | null) => void; /** acabou de ser criado */ fresh?: boolean }) {
  const [before] = useState(() => new Set(group.productIds));
  const [chosen, setChosen] = useState(() => new Set([...group.productIds.filter((id) => !marks?.remove.includes(id)), ...(marks?.add ?? [])]));
  const [twins, setTwins] = useState<BoardItem[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const nq = normalize(q.trim());
  const sections = useMemo(() => groupBySection(products.filter((p) => !nq || normalize(`${p.name} ${p.section}`).includes(nq))), [products, nq]);
  // item com 8 grupos não recebe mais um; se já usa este, pode desmarcar
  const twin = (p: BoardItem) => (before.has(p.id) ? null : twinOf(p, group, groups));
  const blocked = (p: BoardItem) => twin(p) === "priced" || (p.full && !before.has(p.id) && !twin(p));
  const mark = (list: BoardItem[], on: boolean) =>
    setChosen((c) => {
      const n = new Set(c);
      for (const p of list) {
        if (blocked(p)) continue;
        if (on) n.add(p.id);
        else n.delete(p.id);
      }
      return n;
    });
  const add = [...chosen].filter((id) => !before.has(id));
  const remove = [...before].filter((id) => !chosen.has(id));
  const dirty = add.length + remove.length > 0;
  const close = () => onClose(dirty ? { add, remove } : null);
  /** `swap`: o que fazer com os itens que já têm outro com esse nome (null = ainda não perguntou) */
  async function save(swap: boolean | null = null) {
    if (!dirty) return close();
    const mine = products.filter((p) => add.includes(p.id) && twin(p));
    if (mine.length && swap == null) return setTwins(mine);
    setTwins(null);
    const ids = mine.map((p) => p.id);
    const send = swap ? add : add.filter((id) => !ids.includes(id));
    if (!send.length && !remove.length) return onClose(null);
    setBusy(true);
    const ok = await onSave(send, remove, swap ? ids : []);
    setBusy(false);
    if (ok) onClose(null);
  }
  const allOwn = Boolean(twins?.every((p) => twin(p) === "own"));
  return (
    <>
    <Window
      title={`Em quais itens vale “${group.name}”?`}
      note={marks ? "Continue de onde parou: falta salvar." : fresh ? "Marque os itens em que o cliente pode escolher. Dá para mudar depois." : "Marque os itens em que o cliente pode escolher."}
      onClose={close}
      busy={busy}
      footer={
        <button type="button" onClick={() => void save()} disabled={busy} className={cn(dark, "flex-1")}>
          {busy && <Loader2 className="animate-spin" />}
          {dirty ? (chosen.size ? `Salvar em ${itemsText(chosen.size)}` : "Tirar de todos os itens") : fresh ? "Escolher depois" : "Fechar"}
        </button>
      }
    >
      {products.length > 8 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder="Buscar item ou seção" aria-label="Buscar item ou seção" className="h-12 w-full rounded-full bg-card pl-11 pr-4 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink" />
        </div>
      )}
      {sections.length === 0 && <p className="px-2 py-6 text-center text-[14.5px] text-fg-2">Nenhum item com “{q.trim()}”.</p>}
      {sections.map((s) => {
        const free = s.items.filter((p) => !blocked(p));
        const on = free.filter((p) => chosen.has(p.id)).length;
        const all = free.length > 0 && on === free.length;
        return (
          <section key={s.section} aria-label={s.section} className="overflow-hidden rounded-[22px] bg-card shadow-float">
            <label className="flex min-h-[52px] cursor-pointer items-center gap-3 border-b border-line bg-sunken/40 px-3.5 py-2">
              <input type="checkbox" checked={all} disabled={!free.length} onChange={() => mark(free, !all)} aria-label={`Todos de ${s.section}`} className="peer sr-only" />
              <Box on={all} some={on > 0} off={!free.length} />
              <span className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-ink">{s.section}</span>
              <span className="shrink-0 text-[13px] tabular-nums text-fg-2">{on ? `${on} de ${s.items.length}` : "Marcar todos"}</span>
            </label>
            <ul className="divide-y divide-line">
              {s.items.map((p) => {
                const no = blocked(p);
                return (
                  <li key={p.id}>
                    <label className={cn("flex min-h-[56px] items-center gap-3 px-3.5 py-2", no ? "cursor-not-allowed" : "cursor-pointer")}>
                      <input type="checkbox" checked={chosen.has(p.id)} disabled={no} onChange={(e) => mark([p], e.target.checked)} className="peer sr-only" />
                      <Box on={chosen.has(p.id)} off={no} />
                      <ItemArt name={p.name} imageUrl={p.imageUrl} emoji={p.emoji} dim={!p.available || no} rounded="rounded-[10px]" className="size-10 shrink-0" />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className={cn("line-clamp-2 text-[15px] font-medium", no ? "text-fg-2" : "text-ink")}>{p.name}</span>
                        {no ? (
                          <span className="text-[12.5px] text-fg-2">{twin(p) ? `Já pergunta “${group.name}” junto do preço` : "Já tem 8 grupos, o máximo por item"}</span>
                        ) : twin(p) ? (
                          <span className="text-[12.5px] text-amber-deep">{twin(p) === "own" ? `Tem “${group.name}” só dele` : `Já usa outro “${group.name}” da loja`}</span>
                        ) : (
                          !p.available && <span className="text-[12.5px] text-fg-3">Esgotado</span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Window>
    {twins && (
      <Window title={twinTitle(twins, allOwn, group.name)} note={`${twins.length === 1 ? "" : `${namesText(twins.map((p) => p.name))}. `}O cliente veria duas listas iguais. Qual fica?`} onClose={() => setTwins(null)}>
        <Actions>
          <Action icon={<Layers2 />} label={allOwn ? "Trocar pela lista da loja" : "Trocar por esta lista"} hint={allOwn ? "O que você mudar aqui passa a valer lá também" : "A outra continua nos itens em que você não mexeu"} onClick={() => void save(true)} />
          <Action icon={<Unlink />} label="Deixar como está" hint={twins.length === 1 ? (allOwn ? "O item continua com a lista só dele" : "O item continua com a que já usa") : allOwn ? "Eles continuam com a lista só deles" : "Eles continuam com a que já usam"} onClick={() => void save(false)} />
        </Actions>
      </Window>
    )}
    </>
  );
}
