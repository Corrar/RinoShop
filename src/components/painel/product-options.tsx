"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ListPlus, Plus, X } from "lucide-react";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, MAX_OPTION_MINUTES, MAX_OPTION_PRICE, type OptionGroup } from "@/lib/cart";
import type { PresetChoice } from "@/lib/service-kinds";
import { centsToInput, parseMoney } from "@/lib/format";
import { typedCount } from "@/lib/typed-count";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import { Input, Select } from "@/components/ui/field";
import { MoneyInput } from "./fields";

type DraftChoice = { id: string; name: string; price: string; minutes: number; per?: boolean };
type DraftGroup = { id: string; name: string; min: number; max: number; choices: DraftChoice[] };

const newId = () => Math.random().toString(36).slice(2, 10);

type Preset = { label: string; min: number; max: number; choices: readonly PresetChoice[] };

/** minutos a mais que a opção soma na duração do serviço */
const MINUTE_STEPS = Array.from({ length: MAX_OPTION_MINUTES / 15 + 1 }, (_, i) => i * 15);
const minuteLabel = (m: number) => (m === 0 ? "+0 min" : m < 60 ? `+${m} min` : m % 60 ? `+${Math.floor(m / 60)}h${m % 60}` : `+${m / 60}h`);

function toDraft(groups: OptionGroup[]): DraftGroup[] {
  return groups.map((g) => ({
    ...g,
    choices: g.choices.map((c) => ({ id: c.id, name: c.name, price: c.price ? centsToInput(c.price) : "", minutes: c.minutes ?? 0, ...(c.per ? { per: true } : {}) })),
  }));
}

/** O que vai para o servidor (que ainda limpa e confere tudo de novo) */
function serialize(groups: DraftGroup[]) {
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    min: g.min,
    max: g.max,
    choices: g.choices.map((c) => ({
      id: c.id,
      name: c.name,
      // o que não dá para ler vai vazio (NaN vira null no JSON) e o servidor recusa; antes virava grátis
      price: c.price.trim() ? parseMoney(c.price) : 0,
      ...(c.minutes > 0 ? { minutes: c.minutes } : {}),
      // a escolha que já somava por kg continua somando
      ...(c.per ? { per: true as const } : {}),
    })),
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
/** presets: botões prontos do ramo da loja */
/** withMinutes: serviço com duração; cada opção pode somar tempo (porte grande, pelo longo) */
export function ProductOptionsEditor({
  initial,
  presets = [],
  suggestions = [],
  withMinutes = false,
  onChange,
}: {
  initial: OptionGroup[];
  presets?: readonly Preset[];
  /** lidas no nome ou na descrição do produto: um toque cria o grupo com as opções da loja */
  suggestions?: readonly Preset[];
  withMinutes?: boolean;
  /** a prévia do formulário acompanha (faixa de duração) */
  onChange?: (groups: ReturnType<typeof serialize>) => void;
}) {
  const [groups, setGroups] = useState<DraftGroup[]>(() => toDraft(initial));
  const change = (fn: (all: DraftGroup[]) => DraftGroup[]) => {
    const next = fn(groups);
    setGroups(next);
    onChange?.(serialize(next));
  };

  const update = (gid: string, fn: (g: DraftGroup) => DraftGroup) =>
    change((all) =>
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
          choices: preset.choices.map((c) =>
            typeof c === "string" ? { id: newId(), name: c, price: "", minutes: 0 } : { id: newId(), name: c.name, price: "", minutes: c.minutes ?? 0 },
          ),
        }
      : { id: newId(), name: "", min: 1, max: 1, choices: [{ id: newId(), name: "", price: "", minutes: 0 }] };
    change((all) => [...all, g]);
  }

  const move = (i: number, d: -1 | 1) =>
    change((all) => {
      const j = i + d;
      if (j < 0 || j >= all.length) return all;
      const next = [...all];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const sample = presets[0]?.choices[0] ?? "Pequeno";
  const sampleChoice = typeof sample === "string" ? sample : sample.name;
  const missing = suggestions.filter((p) => !groups.some((g) => g.name.trim().toLowerCase() === p.label.toLowerCase()));

  return (
    <div className="grid gap-4">
      <input type="hidden" name="options" value={JSON.stringify(serialize(groups))} />

      {groups.length < MAX_OPTION_GROUPS &&
        missing.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => addGroup(p)}
            className="inline-flex h-11 items-center gap-1.5 justify-self-start rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-colors hover:bg-ink/90"
          >
            <ListPlus className="size-4" /> Usar estas opções
            {missing.length > 1 && ` de ${p.label.toLowerCase()}`}
          </button>
        ))}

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
                  placeholder={`Ex.: ${presets[0]?.label ?? "Tamanho"}`}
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
                <IconBtn label={`Remover grupo ${g.name || i + 1}`} onClick={() => change((all) => all.filter((x) => x.id !== g.id))}>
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
              {g.choices.map((c, k) => {
                const wrong = typedMoneyError(c.price, MAX_OPTION_PRICE);
                return (
                <li
                  key={c.id}
                  className={cn(
                    "grid items-center gap-2",
                    withMinutes ? "grid-cols-[minmax(0,1fr)_96px_auto] sm:grid-cols-[minmax(0,1fr)_120px_128px_auto]" : "grid-cols-[minmax(0,1fr)_100px_auto] sm:grid-cols-[minmax(0,1fr)_120px_auto]",
                  )}
                >
                  <Input
                    aria-label={`Opção ${k + 1} de ${g.name || "grupo"}`}
                    value={c.name}
                    onChange={(e) =>
                      update(g.id, (x) => ({ ...x, choices: x.choices.map((y) => (y.id === c.id ? { ...y, name: e.target.value } : y)) }))
                    }
                    placeholder={`Ex.: ${sampleChoice}`}
                    maxLength={60}
                  />
                  <MoneyInput
                    aria-label={`Preço extra de ${c.name || `opção ${k + 1}`}`}
                    value={c.price}
                    onChange={(e) =>
                      update(g.id, (x) => ({ ...x, choices: x.choices.map((y) => (y.id === c.id ? { ...y, price: e.target.value } : y)) }))
                    }
                    placeholder="grátis"
                    aria-invalid={wrong ? true : undefined}
                  />
                  {withMinutes && (
                    <Select
                      aria-label={`Tempo a mais de ${c.name || `opção ${k + 1}`}`}
                      value={c.minutes}
                      onChange={(e) =>
                        update(g.id, (x) => ({
                          ...x,
                          choices: x.choices.map((y) => (y.id === c.id ? { ...y, minutes: Number(e.target.value) } : y)),
                        }))
                      }
                      className="order-last col-span-2 text-[14px] sm:order-none sm:col-span-1"
                    >
                      {MINUTE_STEPS.map((m) => (
                        <option key={m} value={m}>
                          {minuteLabel(m)}
                        </option>
                      ))}
                    </Select>
                  )}
                  <IconBtn
                    label={`Remover ${c.name || `opção ${k + 1}`}`}
                    disabled={g.choices.length === 1}
                    onClick={() => update(g.id, (x) => ({ ...x, choices: x.choices.filter((y) => y.id !== c.id) }))}
                  >
                    <X />
                  </IconBtn>
                  {wrong && (
                    <p role="status" className="order-last col-span-full text-xs text-danger">
                      {wrong}
                    </p>
                  )}
                </li>
                );
              })}
            </ul>
            {g.choices.length < MAX_OPTION_CHOICES && (
              <button
                type="button"
                onClick={() => update(g.id, (x) => ({ ...x, choices: [...x.choices, { id: newId(), name: "", price: "", minutes: 0 }] }))}
                className="hit-y relative inline-flex min-h-9 items-center gap-1.5 justify-self-start text-[13px] font-semibold text-ink underline-offset-4 hover:underline"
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
            className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
          >
            <ListPlus className="size-4" /> Novo grupo
          </button>
          {presets.filter((p) => ![...groups.map((g) => g.name), ...missing.map((m) => m.label)].some((n) => n.trim().toLowerCase() === p.label.toLowerCase())).map((p) => (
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
        active ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function NumberBox({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  // o texto fica livre enquanto a pessoa escreve (null = não está escrevendo) e se acerta ao sair do campo
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="flex items-center gap-1">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={Math.max(min, max)}
        value={typed ?? value}
        onChange={(e) => {
          setTyped(e.target.value);
          const n = typedCount(e.target.value, min, max);
          if (n != null) onChange(n);
        }}
        onBlur={() => setTyped(null)}
        className="h-9 w-14 rounded-[12px] border-[1.5px] border-line-2 bg-card px-2 text-center text-[13.5px] font-semibold text-ink focus:border-ink focus:outline-none"
      />
    </label>
  );
}
