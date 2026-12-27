"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Ellipsis, Package, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/field";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { itemsText, ruleText } from "@/lib/addons";
import { choiceIssue, type PhotoGroup } from "@/lib/product-photo/groups";
import { choiceToRow, groupToRows } from "@/lib/product-photo/moves";
import { cn, normalize } from "@/lib/utils";
import { RuleField } from "../addons/group-sheet";
import { Action, Actions, Window, dark } from "../addons/window";
import { MoneyInput } from "../fields";
import { SURFACE } from "../surface";
import { ItemsSheet, type ShopItem } from "./items-sheet";
import { choicesText, confirm, editGroup, groupState, placeGroup, pricedByHand, removeGroup, usersOf, withList, type Work } from "./work";

export type Change = (fn: (w: Work) => Work) => void;
/** Mudança grande (tira, passa para o outro lado): a tela oferece desfazer */
export type Move = (text: string, fn: (w: Work) => Work) => void;

export type OpenWindow = { group: string; what: "menu" | "rule" } | { group: string; what: "items"; /** os próximos grupos da mesma pergunta, um por vez */ next?: string[]; of?: number } | { group: string; what: "choice"; index: number } | { group: string; what: "section"; /** sem ela, o grupo inteiro vira itens */ index?: number };

/** Os grupos de adicionais achados na foto, cada um num cartão */
export function GroupCards({ work, shop, open, onOpen, win, onWin: setWin, onChange, onMove, disabled }: { work: Work; shop: readonly ShopItem[]; open: ReadonlySet<string>; onOpen: (key: string, on: boolean) => void; win: OpenWindow | null; onWin: (o: OpenWindow | null) => void; onChange: Change; onMove: Move; disabled: boolean }) {
  const g = win && work.groups.find((x) => x.key === win.group);
  const close = () => setWin(null);
  if (!work.groups.length) return null;
  const users = g ? usersOf(work, g.key) : null;
  const choice = g && win?.what === "choice" ? g.choices[win.index] : null;
  return (
    <section aria-labelledby="adicionais-achados" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <div className="px-1">
        <h2 id="adicionais-achados" className="text-[20px] font-bold tracking-[-0.02em] text-ink">
          Adicionais encontrados
        </h2>
        <p className="text-[13.5px] text-fg-2">O cliente escolhe dentro do item.</p>
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
        {work.groups.map((x) => (
          <GroupCard key={x.key} work={work} group={x} open={open.has(x.key)} onToggle={() => onOpen(x.key, !open.has(x.key))} onWindow={setWin} onChange={onChange} disabled={disabled} />
        ))}
      </ul>

      {g && win?.what === "menu" && (
        <Window title={g.name || "Grupo"} onClose={close}>
          <Actions>
            <Action icon={<SlidersHorizontal />} label="Mudar a regra" hint={ruleText(g, g.choices.length)} onClick={() => setWin({ group: g.key, what: "rule" })} />
            <Action
              icon={<Package />}
              label={g.choices.length === 1 ? "Isto é um produto" : `Estes ${g.choices.length} são produtos`}
              hint="Saem dos adicionais e entram na lista de itens"
              onClick={() => setWin({ group: g.key, what: "section" })}
            />
            <Action icon={<Trash2 />} label="Tirar este grupo" danger onClick={() => (close(), onMove(`“${g.name}” saiu.`, (w) => removeGroup(w, g.key)))} />
          </Actions>
        </Window>
      )}
      {g && choice && win?.what === "choice" && (
        <Window title={choice.name || "Adicional"} note={`Em “${g.name}”`} onClose={close}>
          <Actions>
            <Action
              icon={<Package />}
              label="Isto é um produto"
              hint="Se vende sozinho: vai para a lista de itens"
              onClick={() => setWin({ group: g.key, what: "section", index: win.index })}
            />
            <Action
              icon={<Trash2 />}
              label="Tirar"
              danger
              onClick={() => (close(), onMove(`“${choice.name}” saiu.`, (w) => (g.choices.length === 1 ? removeGroup(w, g.key) : editGroup(w, g.key, { choices: g.choices.filter((_, i) => i !== win.index) }))))}
            />
          </Actions>
        </Window>
      )}
      {g && win?.what === "section" && (
        <SectionWindow
          one={win.index == null ? null : (g.choices[win.index]?.name ?? "")}
          group={g.name}
          sections={[...work.items, ...shop].map((r) => r.section)}
          onClose={close}
          onPick={(section) => {
            const { index } = win;
            close();
            onMove(`“${index == null ? g.name : g.choices[index]?.name}” foi para a seção “${section}”.`, (w) => withList(w, index == null ? groupToRows(w, g.key, section) : choiceToRow(w, g.key, index, section)));
          }}
        />
      )}
      {g && win?.what === "rule" && (
        <RuleWindow
          group={g}
          onClose={close}
          onSave={(rule) => {
            close();
            onChange((w) => editGroup(w, g.key, rule));
          }}
        />
      )}
      {g && users && win?.what === "items" && (
        <ItemsSheet
          key={g.key}
          group={g}
          at={win.of && win.of > 1 ? `Grupo ${win.of - (win.next?.length ?? 0)} de ${win.of}` : undefined}
          rows={work.items}
          chosen={[...users.rows.map((r) => r.key), ...users.shop]}
          shop={shop}
          onClose={close}
          onSave={(rows, inShop) => {
            const [group, ...next] = win.next ?? [];
            setWin(group ? { group, what: "items", next, of: win.of } : null);
            onChange((w) => placeGroup(w, g.key, rows, inShop));
          }}
        />
      )}
    </section>
  );
}

function GroupCard({ work, group: g, open, onToggle, onWindow, onChange, disabled }: { work: Work; group: PhotoGroup; open: boolean; onToggle: () => void; onWindow: (o: OpenWindow) => void; onChange: Change; disabled: boolean }) {
  const { issue, note, items } = groupState(work, g);
  // dois grupos de mesmo nome (o do quadro e o do "monte o seu") se separam por aqui
  const only = items === 1 ? usersOf(work, g.key).rows[0]?.name.trim() : null;
  const body = `g-${g.key}`;
  const names = g.choices.map((c) => normalize(c.name));
  return (
    <li data-key={g.key} data-group={g.name} className={cn(SURFACE, "scroll-mt-24 overflow-hidden", issue && "ring-[1.5px] ring-danger/60")}>
      <div className="py-3.5 pl-4 pr-2">
        <div className="flex items-center gap-1">
          <h3 className="min-w-0 flex-1">
            <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? body : undefined} className="hit-y relative flex max-w-full items-center gap-1.5 text-left">
              <span className="line-clamp-2 text-[18px] font-semibold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">{g.name || "Sem nome"}</span>
              <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-fg-3 transition-transform duration-200", open && "rotate-180")} />
            </button>
          </h3>
          {items > 0 && (
            <button type="button" disabled={disabled} onClick={() => onWindow({ group: g.key, what: "items" })} aria-label={`Em ${itemsText(items)}. Escolher em quais itens vale ${g.name}`} className="hit-y relative inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border-[1.5px] border-line-2 pl-3 pr-2 text-[13px] font-semibold text-ink transition-colors hover:border-ink">
              Em {itemsText(items)} <ChevronRight className="size-3.5" aria-hidden />
            </button>
          )}
          <button type="button" disabled={disabled} onClick={() => onWindow({ group: g.key, what: "menu" })} aria-label={`Mais opções de ${g.name}`} className="hit relative grid size-10 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink">
            <Ellipsis className="size-5" />
          </button>
        </div>
        <p className="pr-3 text-[13.5px] leading-snug text-fg-2">
          {ruleText(g, g.choices.length)}
          {only && (
            <>
              {" · "}só em <b className="font-semibold text-ink">{only}</b>
            </>
          )}
        </p>
        {!open && <p className="mt-1 line-clamp-2 pr-3 text-[13.5px] leading-snug text-fg-2">{choicesText(g.choices)}</p>}
        {issue && (
          <button type="button" onClick={() => open || onToggle()} className="mt-1.5 min-h-8 text-left text-[13.5px] font-semibold text-danger">
            {issue}
          </button>
        )}
      </div>
      {!issue && note && (
        <div className="mx-3 mb-3 flex flex-wrap items-center gap-2 rounded-[18px] bg-amber-soft py-2.5 pl-4 pr-2.5">
          <p className="min-w-[120px] flex-1 text-[13.5px] font-medium leading-snug text-amber-deep">{note}</p>
          {items > 0 && (
            <button type="button" disabled={disabled} onClick={() => onChange((w) => confirm(w, g.key))} className="h-11 shrink-0 rounded-full px-3 text-[13.5px] font-semibold text-ink underline underline-offset-2">
              Está certo
            </button>
          )}
          <button type="button" disabled={disabled} onClick={() => onWindow({ group: g.key, what: "items" })} className="h-11 shrink-0 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink transition-opacity hover:opacity-90">
            {items > 0 ? "Ver itens" : "Escolher itens"}
          </button>
        </div>
      )}
      {open && (
        <div id={body} className="grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-line px-3 pb-3 pt-3">
          <label className="grid gap-1.5">
            <span className="px-1 text-[13px] font-medium text-fg-2">Nome do grupo</span>
            <Input value={g.name} maxLength={40} disabled={disabled} onChange={(e) => onChange((w) => editGroup(w, g.key, { name: e.target.value }))} className="text-[16px]!" />
          </label>
          <button type="button" disabled={disabled} onClick={() => onWindow({ group: g.key, what: "rule" })} className="flex min-h-11 items-center justify-between gap-2 rounded-[14px] bg-sunken/60 px-3.5 py-2 text-left text-[14.5px] font-medium text-ink">
            {ruleText(g, g.choices.length)} <Pencil className="size-4 shrink-0 text-fg-3" aria-hidden />
          </button>
          <ul aria-label={`Escolhas de ${g.name}`} className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {g.choices.map((c, i) => {
              const twice = names.indexOf(names[i]) !== i;
              const wrong = choiceIssue(c) ?? (twice ? "Nome repetido" : null);
              const patch = (over: Partial<typeof c>) => onChange((w) => editGroup(w, g.key, { choices: g.choices.map((x, k) => (k === i ? { ...x, ...over } : x)) }));
              return (
                <li key={i} data-choice={c.name} className="grid grid-cols-[minmax(0,1fr)_104px_36px] items-center gap-1.5">
                  <Input aria-label={`Nome do adicional ${i + 1}`} value={c.name} maxLength={60} disabled={disabled} onChange={(e) => patch({ name: e.target.value })} className="px-3! text-[16px]!" />
                  <MoneyInput
                    aria-label={`Preço de ${c.name || `adicional ${i + 1}`}`}
                    value={c.price}
                    placeholder="0,00"
                    maxLength={10}
                    disabled={disabled}
                    aria-invalid={choiceIssue(c) ? true : undefined}
                    onChange={(e) => (patch({ price: e.target.value }))}
                    onBlur={() => onChange((w) => (choiceIssue(c) ? w : pricedByHand(w, { group: g.key, choice: c.name })))}
                    className="[&>span]:left-3! [&_input]:pl-[34px]! [&_input]:pr-2! [&_input]:text-[16px]! [&_input]:tabular-nums"
                  />
                  <button type="button" disabled={disabled} onClick={() => onWindow({ group: g.key, what: "choice", index: i })} aria-label={`Mais opções de ${c.name}`} className="hit relative grid size-9 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink">
                    <Ellipsis className="size-5" />
                  </button>
                  {wrong && <p className="col-span-full px-1 text-[12.5px] font-medium text-danger">{wrong}</p>}
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={onToggle} className="mt-1 inline-flex h-11 items-center gap-1.5 justify-self-start rounded-full bg-sunken px-5 text-[14.5px] font-semibold text-ink">
            <Check className="size-4" /> Pronto
          </button>
        </div>
      )}
    </li>
  );
}

/** Adicional que na verdade é produto: em qual seção ele entra. O nome do grupo ("Proteínas") não serve de seção */
function SectionWindow({ one, group, sections, onPick, onClose }: { /** nome da escolha; null = o grupo inteiro */ one: string | null; group: string; sections: readonly string[]; onPick: (section: string) => void; onClose: () => void }) {
  const known = [...new Map(sections.map((s) => s.trim()).filter(Boolean).map((s) => [normalize(s), s])).values()];
  const [other, setOther] = useState(!known.length);
  const [name, setName] = useState(one == null ? group : "");
  return (
    <Window title={one == null ? "Em qual seção eles ficam?" : `Em qual seção fica “${one}”?`} note={one == null ? "Eles saem dos adicionais e viram itens da lista." : "Ele sai dos adicionais e vira um item da lista."} onClose={onClose}>
      {known.length > 0 && (
        <Actions>
          {known.map((s) => (
            <Action key={normalize(s)} icon={<ChevronRight />} label={s} onClick={() => onPick(s)} />
          ))}
          {!other && <Action icon={<Plus />} label="Outra seção" onClick={() => setOther(true)} />}
        </Actions>
      )}
      {other && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onPick(name.replace(/\s+/g, " ").trim());
          }}
          className="grid gap-2"
        >
          <label className="grid gap-1.5">
            <span className="px-1 text-[13px] font-medium text-fg-2">Nome da seção nova</span>
            <Input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} className="text-[16px]!" />
          </label>
          <button type="submit" disabled={!name.trim()} className={dark}>
            Pronto
          </button>
        </form>
      )}
    </Window>
  );
}

function RuleWindow({ group: g, onSave, onClose }: { group: PhotoGroup; onSave: (r: { min: number; max: number }) => void; onClose: () => void }) {
  const [rule, setRule] = useState({ min: g.min, max: g.max || MAX_OPTION_CHOICES });
  return (
    <Window
      title={g.name || "Grupo"}
      onClose={onClose}
      footer={
        <button type="button" onClick={() => onSave(rule)} className={cn(dark, "flex-1")}>
          Pronto
        </button>
      }
    >
      <RuleField min={rule.min} max={rule.max} total={g.choices.length} onChange={setRule} />
    </Window>
  );
}
