"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ListPlus, Plus, X } from "lucide-react";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, type OptionGroup } from "@/lib/cart";
import { centsToInput, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/field";
import { MoneyInput } from "./fields";

type DraftChoice = { id: string; name: string; price: string };
type DraftGroup = { id: string; name: string; min: number; max: number; choices: DraftChoice[] };

const newId = () => Math.random().toString(36).slice(2, 10);

type Preset = { label: string; min: number; max: number; choices: readonly string[] };

const FOOD_PRESETS: Preset[] = [
  { label: "Ponto da carne", min: 1, max: 1, choices: ["Mal passado", "Ao ponto", "Bem passado"] },
  { label: "Tamanho", min: 1, max: 1, choices: ["Pequeno", "Médio", "Grande"] },
  { label: "Adicionais", min: 0, max: 3, choices: ["Bacon", "Cheddar", "Ovo"] },
];

function toDraft(groups: OptionGroup[]): DraftGroup[] {
  return groups.map((g) => ({
    ...g,
    choices: g.choices.map((c) => ({ id: c.id, name: c.name, price: c.price ? centsToInput(c.price) : "" })),
  }));
}

/** O que vai para o servidor (que ainda limpa e confere tudo de novo) */
function serialize(groups: DraftGroup[]) {
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    min: g.min,
    max: g.max,
    choices: g.choices.map((c) => ({ id: c.id, name: c.name, price: c.price.trim() ? parseMoney(c.price) || 0 : 0 })),
  }));
}

function rule(g: DraftGroup) {
  const n = g.choices.filter((c) => c.name.trim()).length || g.choices.length;
  if (g.min >= 1 && g.max === 1) return "Obrigatório: escolhe 1";
  if (g.min === 0 && g.max === 1) return "Opcional: até 1";
  if (g.min === 0) return g.max >= n ? "Opcional: quantos quiser" : `Opcional: até ${g.max}`;
  return g.min === g.max ? `Obrigatório: escolhe ${g.min}` : `Obrigatório: de ${g.min} a ${g.max}`;
}

/**
 * Grupos de opções do produto (ponto da carne, tamanho, borda, adicionais pagos).
 * Vai para o servidor como JSON no campo escondido "options".
 */
/** presets: botões prontos (o padrão é o de comida; serviço usa os do ramo) */
export function ProductOptionsEditor({ initial, presets = FOOD_PRESETS }: { initial: OptionGroup[]; presets?: Preset[] }) {
  const [groups, setGroups] = useState<DraftGroup[]>(() => toDraft(initial));

  const update = (gid: string, fn: (g: DraftGroup) => DraftGroup) =>
    setGroups((all) =>
      all.map((g) => {
        if (g.id !== gid) return g;
        const next = fn(g);
        // mantém mínimo e máximo coerentes com a quantidade de opções
        const total = Math.max(1, next.choices.length);
        const max = Math.max(1, Math.min(total, next.max));
        return { ...next, max, min: Math.min(next.min, max) };
      }),
    );

  function addGroup(preset?: Preset) {
    if (groups.length >= MAX_OPTION_GROUPS) return;
    const g: DraftGroup = preset
      ? {
          id: newId(),
          name: preset.label,
          min: preset.min,
          max: preset.max,
          choices: preset.choices.map((name) => ({ id: newId(), name, price: "" })),
        }
      : { id: newId(), name: "", min: 1, max: 1, choices: [{ id: newId(), name: "", price: "" }] };
    setGroups((all) => [...all, g]);
  }

  const move = (i: number, d: -1 | 1) =>
    setGroups((all) => {
      const j = i + d;
      if (j < 0 || j >= all.length) return all;
      const next = [...all];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <div className="grid gap-4">
      <input type="hidden" name="options" value={JSON.stringify(serialize(groups))} />

      {groups.map((g, i) => {
        const required = g.min > 0;
        return (
          <fieldset key={g.id} className="grid gap-3 rounded-[20px] border-[1.5px] border-line-2 p-4">
            <legend className="sr-only">Grupo {i + 1}</legend>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor={`og-${g.id}`} className="text-[12.5px] font-medium text-fg-3">
                  Nome do grupo
                </label>
                <Input
                  id={`og-${g.id}`}
                  value={g.name}
                  onChange={(e) => update(g.id, (x) => ({ ...x, name: e.target.value }))}
                  placeholder="Ex.: Ponto da carne"
                  maxLength={40}
                  className="mt-1"
                />
              </div>
              <div className="mt-6 flex shrink-0 gap-1">
                <IconBtn label="Subir grupo" onClick={() => move(i, -1)} disabled={i === 0}>
                  <ChevronUp />
                </IconBtn>
                <IconBtn label="Descer grupo" onClick={() => move(i, 1)} disabled={i === groups.length - 1}>
                  <ChevronDown />
                </IconBtn>
                <IconBtn label={`Remover grupo ${g.name || i + 1}`} onClick={() => setGroups((all) => all.filter((x) => x.id !== g.id))}>
                  <X />
                </IconBtn>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Pill active={required && g.max === 1} onClick={() => update(g.id, (x) => ({ ...x, min: 1, max: 1 }))}>
                Obrigatório, escolhe 1
              </Pill>
              <Pill
                active={!required}
                onClick={() => update(g.id, (x) => ({ ...x, min: 0, max: x.max === 1 ? x.choices.length : x.max }))}
              >
                Opcional
              </Pill>
              <span className="ml-auto flex items-center gap-1.5 text-[12.5px] text-fg-2">
                <NumberBox label="Mínimo" value={g.min} min={0} max={g.choices.length} onChange={(v) => update(g.id, (x) => ({ ...x, min: v, max: Math.max(x.max, v) }))} />
                <NumberBox label="Máximo" value={g.max} min={1} max={g.choices.length} onChange={(v) => update(g.id, (x) => ({ ...x, max: v }))} />
              </span>
            </div>
            <p className="-mt-1 text-[12.5px] text-fg-3">
              {rule(g)}
              {(!g.name.trim() || !g.choices.some((c) => c.name.trim())) && (
                <span className="text-coral"> · Sem nome do grupo e ao menos uma opção, ele não é salvo.</span>
              )}
            </p>

            <ul className="grid gap-2">
              {g.choices.map((c, k) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_120px_auto] items-center gap-2">
                  <Input
                    aria-label={`Opção ${k + 1} de ${g.name || "grupo"}`}
                    value={c.name}
                    onChange={(e) =>
                      update(g.id, (x) => ({ ...x, choices: x.choices.map((y) => (y.id === c.id ? { ...y, name: e.target.value } : y)) }))
                    }
                    placeholder="Ex.: Bacon"
                    maxLength={60}
                  />
                  <MoneyInput
                    aria-label={`Preço extra de ${c.name || `opção ${k + 1}`}`}
                    value={c.price}
                    onChange={(e) =>
                      update(g.id, (x) => ({ ...x, choices: x.choices.map((y) => (y.id === c.id ? { ...y, price: e.target.value } : y)) }))
                    }
                    placeholder="grátis"
                  />
                  <IconBtn
                    label={`Remover ${c.name || `opção ${k + 1}`}`}
                    disabled={g.choices.length === 1}
                    onClick={() => update(g.id, (x) => ({ ...x, choices: x.choices.filter((y) => y.id !== c.id) }))}
                  >
                    <X />
                  </IconBtn>
                </li>
              ))}
            </ul>
            {g.choices.length < MAX_OPTION_CHOICES && (
              <button
                type="button"
                onClick={() => update(g.id, (x) => ({ ...x, choices: [...x.choices, { id: newId(), name: "", price: "" }] }))}
                className="inline-flex items-center gap-1.5 justify-self-start text-[13px] font-semibold text-ink underline-offset-4 hover:underline"
              >
                <Plus className="size-4" /> Adicionar opção
              </button>
            )}
          </fieldset>
        );
      })}

      {groups.length < MAX_OPTION_GROUPS && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => addGroup()}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-white"
          >
            <ListPlus className="size-4" /> Novo grupo
          </button>
          {presets.filter((p) => !groups.some((g) => g.name.trim().toLowerCase() === p.label.toLowerCase())).map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => addGroup(p)}
              className="h-9 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink"
            >
              + {p.label}
            </button>
          ))}
        </div>
      )}
      {groups.length > 0 && (
        <p className="text-[12.5px] text-fg-3">Opção sem preço sai grátis. O preço extra soma ao do produto, e o servidor confere tudo no pedido.</p>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-9 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent [&_svg]:size-4"
    >
      {children}
    </button>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
        active ? "bg-ink text-white" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function NumberBox({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-1">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={Math.max(min, max)}
        value={value}
        onChange={(e) => {
          const n = Math.floor(Number(e.target.value));
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(Math.max(min, max), n)));
        }}
        className="h-9 w-14 rounded-[12px] border-[1.5px] border-line-2 bg-card px-2 text-center text-[13.5px] font-semibold text-ink focus:border-ink focus:outline-none"
      />
    </label>
  );
}
