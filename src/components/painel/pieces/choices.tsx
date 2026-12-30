"use client";

import { useState, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import { Input, Select } from "@/components/ui/field";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { cn, normalize } from "@/lib/utils";
import { presetSizes } from "@/lib/variants";
import { newId, splitNames } from "../charge/form";
import { ONE_SIZE } from "../pecas/grid";

/* Os botões de tamanho e de cor: os mesmos no cadastro da peça e em "Novas peças" */

type Named = { id: string; name: string };
type Picking = { list: readonly Named[]; max?: number; onAdd: (list: Named[]) => void; onRemove: (id: string) => void };

const SET_NAME: Record<string, string> = { letras: "PP a XG", numeros: "34 a 48", calcado: "Calçado", infantil: "Infantil", unico: "Tamanho único" };
/** o id fica gravado na peça */
export const COLORS: readonly Named[] = ["Preto", "Branco", "Bege", "Marrom", "Cinza", "Azul", "Verde", "Vermelho", "Rosa", "Amarelo", "Estampado"].map((name) => ({ id: `cor_${normalize(name)}`, name }));

const chip = (on: boolean) =>
  cn(
    "inline-flex h-11 min-w-11 max-w-full items-center justify-center rounded-full px-3 text-[15px] font-semibold transition-[background-color,color,transform] duration-200 active:scale-[.96] disabled:opacity-40 motion-reduce:transition-none",
    on ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-hover",
  );
const same = (a: string, b: string) => normalize(a) === normalize(b);
const upper = (name: string) => name.charAt(0).toLocaleUpperCase("pt-BR") + name.slice(1);

/** Botões que ligam e desligam cada um, e o "+" para escrever o que não está na lista */
function Picks({ label, other, example, ready, list, max = MAX_OPTION_CHOICES, onAdd, onRemove, end }: Picking & { label: string; /** nome do botão "+" */ other: string; example: string; ready: readonly Named[]; end?: ReactNode }) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  // o "P" que virou "Pequeno" ocupa o lugar dele
  const taken = ready.map((r) => list.find((x) => same(x.name, r.name)) ?? list.find((x) => x.id === r.id) ?? r);
  const shown = [...taken.filter((x, i) => taken.findIndex((y) => y.id === x.id) === i), ...list.filter((x) => !taken.some((r) => r.id === x.id))];
  const add = () => {
    const names = splitNames(text).filter((name) => !list.some((x) => same(x.name, name)));
    if (names.length) onAdd(names.map((name) => ready.find((r) => same(r.name, name) && !list.some((x) => x.id === r.id)) ?? { id: newId(), name: upper(name) }));
    setText("");
    setTyping(false);
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <div role="group" aria-label={label} className="flex flex-wrap gap-x-1.5 gap-y-2">
        {shown.map((x) => {
          const on = list.some((y) => y.id === x.id);
          return (
            <button key={x.id} type="button" aria-pressed={on} disabled={!on && list.length >= max} onClick={() => (on ? onRemove(x.id) : onAdd([{ id: x.id, name: x.name }]))} className={chip(on)}>
              <span className="truncate">{x.id === ONE_SIZE ? "Tamanho único" : x.name}</span>
            </button>
          );
        })}
        {!typing && list.length < max && (
          <button type="button" aria-label={other} onClick={() => setTyping(true)} className="grid size-11 place-items-center rounded-full border border-line-2 text-ink hover:border-ink">
            <Plus className="size-[18px]" />
          </button>
        )}
        {end}
      </div>
      {typing && (
        <div className="flex gap-2">
          <Input
            aria-label={other}
            autoFocus
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (text.trim()) add();
            }}
            onBlur={() => !text.trim() && setTyping(false)}
            placeholder={example}
            maxLength={120}
            enterKeyHint="done"
            className="text-[16px]!"
          />
          <button type="button" onClick={add} disabled={!text.trim()} aria-label="Pôr na lista" className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink disabled:opacity-35">
            <Check className="size-[18px]" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Os tamanhos de uma numeração, com a troca de numeração ao lado */
export function SizePicks({ set, onSet, label = <span className="text-[13px] font-medium text-fg-2">Tamanhos</span>, noOne = false, children, ...pick }: Picking & { /** id de presetSizes */ set: string; onSet: (id: string) => void; label?: ReactNode; /** já tem tamanhos: "Tamanho único" não cabe junto */ noOne?: boolean; /** no lugar dos botões */ children?: ReactNode }) {
  const now = presetSizes.find((p) => p.id === set) ?? presetSizes[0];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex items-center justify-between gap-3">
        {label}
        <Select aria-label="Numeração" value={now.id} onChange={(e) => onSet(e.target.value)} className="w-auto! max-w-[190px] text-[16px]">
          {presetSizes.filter((p) => !noOne || p.id !== "unico").map((p) => (
            <option key={p.id} value={p.id}>
              {SET_NAME[p.id] ?? p.name}
            </option>
          ))}
        </Select>
      </div>
      {children ?? <Picks key={now.id} label="Tamanhos" other="Outro tamanho" example="Ex.: 50, 52" ready={now.sizes} {...pick} />}
    </div>
  );
}

/** Só "+ Cor" até a pessoa abrir: a maioria das peças tem uma cor e não precisa dizer */
export function ColorPicks(pick: Picking) {
  const [open, setOpen] = useState(false);
  if (open)
    return (
      <Picks
        label="Cores"
        other="Outra cor"
        example="Ex.: Lilás, Vinho"
        ready={COLORS}
        {...pick}
        end={
          <button type="button" onClick={() => setOpen(false)} className="h-11 px-2.5 text-[14.5px] font-semibold text-ink underline underline-offset-4">
            Pronto
          </button>
        }
      />
    );
  return (
    <div role="group" aria-label="Cores" className="flex flex-wrap gap-2">
      {pick.list.map((c) => (
        <button key={c.id} type="button" aria-pressed="true" onClick={() => pick.onRemove(c.id)} className={chip(true)}>
          <span className="truncate">{c.name}</span>
        </button>
      ))}
      {pick.list.length < (pick.max ?? MAX_OPTION_CHOICES) && (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line-2 px-3.5 text-[15px] font-semibold text-ink hover:border-ink">
          <Plus className="size-4" aria-hidden /> Cor
        </button>
      )}
    </div>
  );
}
