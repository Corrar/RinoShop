"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Ellipsis, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { MAX_OPTION_CHOICES, MAX_OPTION_PRICE } from "@/lib/cart";
import { checkAddonGroup, itemsText, namesText, newAddonId, ruleText, type AddonChoice, type AddonChoiceInput } from "@/lib/addons";
import type { AddonView } from "@/lib/addons-server";
import { centsToInput, parseMoney } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/field";
import { SURFACE } from "../surface";
import { MoneyInput } from "../fields";
import { Wrong } from "../charge/ui";
import { MinutesSelect, minutesText } from "./group-sheet";
import { StockSwitch } from "./stock-switch";

/** O que o cartão pede para a página (que grava na hora e desfaz se der errado) */
export type CardActions = {
  /** devolve o erro, ou null se gravou */
  saveChoice: (g: AddonView, c: Partial<AddonChoiceInput> & { id: string }) => Promise<string | null>;
  removeChoice: (g: AddonView, c: AddonChoice) => void;
  moveChoice: (g: AddonView, c: AddonChoice, d: -1 | 1) => void;
  setOff: (g: AddonView, c: AddonChoice, off: boolean) => void;
  openItems: (g: AddonView) => void;
  openMenu: (g: AddonView) => void;
};

/** Erro de um adicional novo ou mudado, na hora em que é digitado (o servidor confere de novo) */
function choiceError(g: AddonView, c: AddonChoiceInput & { id: string }) {
  const known = g.choices.some((x) => x.id === c.id);
  const r = checkAddonGroup({ ...g, choices: known ? g.choices.map((x) => (x.id === c.id ? c : x)) : [...g.choices, c] });
  return !c.name.trim() ? "Dê um nome a este adicional." : r.ok ? null : r.message;
}

export function GroupCard({ group: g, own, show, open, onToggle, withMinutes, actions }: { group: AddonView; /** itens com um grupo de mesmo nome só deles: o que muda aqui não chega lá */ own: string[]; /** as escolhas que passam na busca ou no filtro (null = todas) */ show: ReadonlySet<string> | null; open: boolean; onToggle: () => void; withMinutes: boolean; actions: CardActions }) {
  const [editing, setEditing] = useState<string | null>(null);
  const items = g.productIds.length;
  const off = g.choices.filter((c) => c.off).length;
  const lines = show ? g.choices.filter((c) => show.has(c.id)) : g.choices;
  const body = `grupo-${g.id}`;
  return (
    <li className={cn(SURFACE, "scroll-mt-20 overflow-hidden")} id={`g-${g.id}`} data-group={g.name}>
      <div className="py-3 pl-4 pr-2 sm:pl-5 sm:pr-3">
        <div className="flex items-center gap-1">
          <h2 className="min-w-0 flex-1">
            <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? body : undefined} className="hit-y group relative flex max-w-full items-center gap-1.5 text-left">
              <span className="line-clamp-2 text-[19px] font-semibold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">{g.name}</span>
              <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-fg-3 transition-transform duration-200", open && "rotate-180")} />
            </button>
          </h2>
          {items > 0 && (
            <button
              type="button"
              onClick={() => actions.openItems(g)}
              aria-label={`Em ${itemsText(items)}. Escolher em quais itens vale ${g.name}`}
              className="hit-y relative inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border-[1.5px] border-line-2 pl-3 pr-2 text-[13px] font-semibold text-ink transition-colors hover:border-ink"
            >
              Em {itemsText(items)} <ChevronRight className="size-3.5" aria-hidden />
            </button>
          )}
          <button type="button" onClick={() => actions.openMenu(g)} aria-label={`Mais opções de ${g.name}`} className="grid size-10 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink">
            <Ellipsis className="size-5" />
          </button>
        </div>
        <p className="pr-3 text-[13.5px] leading-snug text-fg-2">
          {ruleText(g, g.choices.length)}
          {!open && ` · ${g.choices.length} ${g.choices.length === 1 ? "opção" : "opções"}`}
          {off > 0 && <span className="whitespace-nowrap font-semibold text-amber-deep"> · {off === 1 ? "1 acabou" : `${off} acabaram`}</span>}
        </p>
      </div>

      {items === 0 && (
        <div className="mx-3 mb-3 flex items-center gap-3 rounded-[18px] bg-sunken/70 py-2.5 pl-4 pr-2.5">
          <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-fg-2">O cliente ainda não vê: falta dizer em quais itens vale.</p>
          <button type="button" onClick={() => actions.openItems(g)} className="h-10 shrink-0 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink transition-opacity hover:opacity-90">
            Escolher itens
          </button>
        </div>
      )}
      {g.short && items > 0 && (
        <p role="status" className="mx-3 mb-3 flex items-start gap-2.5 rounded-[18px] bg-amber-soft px-4 py-3 text-[13.5px] leading-snug text-amber-deep">
          <TriangleAlert className="mt-px size-[18px] shrink-0" aria-hidden />
          <span>
            <b className="font-semibold">{items === 1 ? "1 item não pode ser pedido agora." : `${items} itens não podem ser pedidos agora.`}</b> O cliente precisa escolher {g.min} em “{g.name}” e {g.choices.length - off === 0 ? "acabou tudo" : "não sobrou o bastante"}. Ligue uma escolha para voltar a vender.
          </span>
        </p>
      )}

      {own.length > 0 && (
        <div className="mx-3 mb-3 flex items-center gap-3 rounded-[18px] bg-sunken/70 py-2.5 pl-4 pr-2.5">
          <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
            <b className="font-semibold text-ink">{namesText(own)}</b> {own.length === 1 ? "tem uma lista só dele" : "têm uma lista só deles"}: o que você muda aqui não chega lá.
          </p>
          <button type="button" onClick={() => actions.openItems(g)} aria-label={`Ver os itens com uma lista de ${g.name} só deles`} className="h-10 shrink-0 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-card">
            Ver
          </button>
        </div>
      )}

      {open && (
        <div id={body} className="border-t border-line">
          <ul className="divide-y divide-line" aria-label={`Escolhas de ${g.name}`}>
            {lines.map((c) => (
              <ChoiceRow
                key={c.id}
                group={g}
                choice={c}
                first={g.choices[0]?.id === c.id}
                last={g.choices.at(-1)?.id === c.id}
                editing={editing === c.id}
                onEdit={(on) => setEditing(on ? c.id : null)}
                withMinutes={withMinutes}
                actions={actions}
              />
            ))}
          </ul>
          {!show && <AddLine group={g} actions={actions} withDivider={lines.length > 0} />}
        </div>
      )}
    </li>
  );
}

const field16 = "[&_input]:h-11! [&_input]:pr-2! [&_input]:text-[16px]! [&_input]:font-semibold [&_input]:tabular-nums";

function ChoiceRow({ group: g, choice: c, first, last, editing, onEdit, withMinutes, actions }: { group: AddonView; choice: AddonChoice; first: boolean; last: boolean; editing: boolean; onEdit: (on: boolean) => void; withMinutes: boolean; actions: CardActions }) {
  // null = ninguém está digitando: mostra o que está gravado
  const [price, setPrice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wrong = price == null ? null : typedMoneyError(price, MAX_OPTION_PRICE);
  const cut = c.name.lastIndexOf(" ") + 1;
  const [head, tail] = [c.name.slice(0, cut), c.name.slice(cut)];
  const shown = price ?? (c.price ? centsToInput(c.price) : "");
  async function commit() {
    if (price == null || wrong) return;
    const next = price.trim() ? parseMoney(price) : 0;
    setPrice(null);
    if (next === c.price) return;
    if ((await actions.saveChoice(g, { id: c.id, price: next })) == null) {
      setSaved(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), 2500);
    }
  }
  return (
    <li data-choice={c.name} className={cn("transition-colors", editing && "bg-sunken/40")}>
      <div className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_100px_92px] items-center gap-2 py-2 pl-4 pr-3 sm:grid-cols-[minmax(0,1fr)_128px_92px] sm:gap-3 sm:pl-5 sm:pr-4">
        <button type="button" onClick={() => onEdit(!editing)} aria-expanded={editing} aria-label={`${c.name}: mudar nome, ordem ou apagar`} className="hit-y group relative min-w-0 py-1 text-left leading-tight">
          <span className={cn("text-[15.5px] font-medium [overflow-wrap:anywhere]", c.off ? "text-fg-3" : "text-ink")}>
            {head}
            {/* o lápis vai junto da última palavra: sozinho na linha de baixo parece solto */}
            <span className={cn(tail.length <= 9 && "whitespace-nowrap")}>
              {tail}
              <Pencil aria-hidden className="ml-1.5 inline size-[13px] align-[-1px] text-fg-3 opacity-70 transition-opacity group-hover:opacity-100" />
            </span>
          </span>
          {c.minutes ? <span className="block text-[12.5px] text-fg-3">{minutesText(c.minutes)}</span> : null}
        </button>
        <div className="relative">
          <MoneyInput
            aria-label={`Preço de ${c.name}`}
            value={shown}
            placeholder="grátis"
            maxLength={10}
            enterKeyHint="done"
            aria-invalid={wrong ? true : undefined}
            onFocus={(e) => {
              setPrice(shown);
              setSaved(false);
              e.currentTarget.select();
            }}
            onChange={(e) => setPrice(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setPrice(null);
            }}
            className={cn(field16, !shown && price == null ? "[&>span]:hidden [&_input]:pl-3!" : "[&>span]:left-3! [&_input]:pl-[34px]!", c.off && "[&_input]:text-fg-3!")}
          />
          {saved && (
            <span className="pointer-events-none absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[#1f7a4a] text-white" aria-hidden>
              <Check className="size-3" strokeWidth={3.5} />
            </span>
          )}
        </div>
        <StockSwitch on={!c.off} name={c.name} onChange={(on) => actions.setOff(g, c, !on)} />
        {wrong && (
          <div className="col-span-full -mt-1 text-right">
            <Wrong>{wrong}</Wrong>
          </div>
        )}
      </div>
      {editing && <ChoiceEditor group={g} choice={c} first={first} last={last} withMinutes={withMinutes || !!c.minutes} onDone={() => onEdit(false)} actions={actions} />}
    </li>
  );
}

/** Aberto ao tocar no nome: o que se muda de vez em quando */
function ChoiceEditor({ group: g, choice: c, first, last, withMinutes, onDone, actions }: { group: AddonView; choice: AddonChoice; first: boolean; last: boolean; withMinutes: boolean; onDone: () => void; actions: CardActions }) {
  const [name, setName] = useState(c.name);
  const [wrong, setWrong] = useState<string | null>(null);
  async function commit(): Promise<boolean> {
    const next = name.replace(/\s+/g, " ").trim();
    if (next === c.name) return true;
    const bad = choiceError(g, { ...c, name: next });
    setWrong(bad);
    if (bad) return false;
    void actions.saveChoice(g, { id: c.id, name: next });
    return true;
  }
  const btn = "inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold transition-colors disabled:opacity-30 [&_svg]:size-[18px]";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pb-3 sm:px-5">
      <div className="flex items-center gap-2">
        <Input
          autoFocus
          aria-label={`Nome de ${c.name}`}
          value={name}
          maxLength={60}
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={wrong ? true : undefined}
          onChange={(e) => (setWrong(null), setName(e.target.value))}
          onBlur={commit}
          onKeyDown={async (e) => {
            if (e.key === "Escape") return onDone();
            if (e.key === "Enter" && (await commit())) onDone();
          }}
          className="text-[16px]!"
        />
        <button type="button" onClick={async () => void ((await commit()) && onDone())} className="h-11 shrink-0 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90">
          Pronto
        </button>
      </div>
      <Wrong>{wrong}</Wrong>
      {withMinutes && <MinutesSelect value={c.minutes ?? 0} name={c.name} onChange={(minutes) => void actions.saveChoice(g, { id: c.id, minutes })} className="text-[16px]!" />}
      <div className="-mx-1 flex flex-wrap items-center">
        <button type="button" disabled={first} onClick={() => actions.moveChoice(g, c, -1)} className={cn(btn, "text-ink hover:bg-sunken")}>
          <ArrowUp /> Subir
        </button>
        <button type="button" disabled={last} onClick={() => actions.moveChoice(g, c, 1)} className={cn(btn, "text-ink hover:bg-sunken")}>
          <ArrowDown /> Descer
        </button>
        <button
          type="button"
          onClick={() => {
            onDone();
            actions.removeChoice(g, c);
          }}
          className={cn(btn, "ml-auto text-danger-deep hover:bg-danger/10")}
        >
          <Trash2 /> Apagar
        </button>
      </div>
    </div>
  );
}

/** Adicional novo no pé da lista. Continua aberto para digitar vários em seguida */
function AddLine({ group: g, actions, withDivider }: { group: AddonView; actions: CardActions; withDivider: boolean }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(() => ({ id: newAddonId(), name: "", price: "" }));
  const [wrong, setWrong] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  if (g.choices.length >= MAX_OPTION_CHOICES)
    return <p className="border-t border-line px-4 py-3.5 text-[13.5px] text-fg-2 sm:px-5">Este grupo já tem {MAX_OPTION_CHOICES}, o máximo. Crie outro grupo para o restante.</p>;
  async function add() {
    const typed = d;
    if (!typed.name.trim() && !typed.price.trim()) return nameRef.current?.focus();
    const next = { id: typed.id, name: typed.name, price: typed.price.trim() ? parseMoney(typed.price) : 0 };
    const bad = choiceError(g, next);
    setWrong(bad);
    if (bad) return;
    setD({ id: newAddonId(), name: "", price: "" });
    nameRef.current?.focus();
    const err = await actions.saveChoice(g, next);
    // não gravou: o que foi digitado volta para o campo
    if (err) {
      setD((now) => (now.name || now.price ? now : typed));
      setWrong(err);
    }
  }
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={cn("flex h-[52px] w-full items-center gap-2 px-4 text-[15px] font-semibold text-ink transition-colors hover:bg-hover sm:px-5", withDivider && "border-t border-line")}>
        <Plus className="size-[18px]" /> Novo adicional
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
      className="grid grid-cols-[minmax(0,1fr)_100px_92px] items-center gap-2 border-t border-line bg-sunken/40 py-3 pl-4 pr-3 sm:grid-cols-[minmax(0,1fr)_128px_92px] sm:gap-3 sm:pl-5 sm:pr-4"
    >
      <Input ref={nameRef} autoFocus aria-label={`Nome do novo adicional de ${g.name}`} placeholder="Nome" value={d.name} maxLength={60} autoComplete="off" aria-invalid={wrong ? true : undefined} onChange={(e) => (setWrong(null), setD({ ...d, name: e.target.value }))} className="text-[16px]!" />
      <MoneyInput aria-label="Preço do novo adicional" placeholder="grátis" value={d.price} maxLength={10} onChange={(e) => (setWrong(null), setD({ ...d, price: e.target.value }))} className={cn(field16, "[&>span]:left-3! [&_input]:pl-[34px]!")} />
      <span className="flex items-center gap-1">
        <button type="submit" aria-label="Adicionar" className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-opacity hover:opacity-90">
          <Check className="size-5" strokeWidth={2.6} />
        </button>
        <button type="button" aria-label="Fechar" onClick={() => (setOpen(false), setWrong(null))} className="grid h-11 w-9 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink">
          <X className="size-[18px]" />
        </button>
      </span>
      {wrong && (
        <div className="col-span-full">
          <Wrong>{wrong}</Wrong>
        </div>
      )}
    </form>
  );
}
