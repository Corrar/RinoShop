"use client";

import { X } from "lucide-react";
import { MAX_OPTION_CHOICES, MAX_OPTION_MINUTES, MAX_OPTION_PRICE } from "@/lib/cart";
import { ADDON_RULES, ruleText } from "@/lib/addons";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import { Input, Select } from "@/components/ui/field";
import { blankChoice, fitRule, namedChoices, type DraftChoice, type DraftGroup } from "./addon-draft";
import { FreeNote } from "./addons/group-sheet";
import { AddLink, Pills } from "./charge/ui";
import { MoneyInput } from "./fields";

/** minutos a mais que a opção soma na duração do serviço */
const MINUTE_STEPS = Array.from({ length: MAX_OPTION_MINUTES / 15 + 1 }, (_, i) => i * 15);
const minuteLabel = (m: number) => (m === 0 ? "+0 min" : m < 60 ? `+${m} min` : m % 60 ? `+${Math.floor(m / 60)}h${m % 60}` : `+${m / 60}h`);

type Rule = (typeof ADDON_RULES)[number]["key"];

/** Nome, regra e lista de um grupo de opções. Serve ao grupo só do item e ao da loja aberto no cadastro */
export function GroupFields({
  group: g,
  onChange,
  withMinutes = false,
  sampleName = "Adicionais",
  sampleChoice = "Bacon",
  isOff,
  focusName,
}: {
  group: DraftGroup;
  onChange: (g: DraftGroup) => void;
  /** serviço com duração; cada opção pode somar tempo (porte grande, pelo longo) */
  withMinutes?: boolean;
  sampleName?: string;
  sampleChoice?: string;
  /** grupo só do item, já salvo: mostra a chave Tem/Acabou */
  isOff?: (c: DraftChoice) => boolean;
  focusName?: boolean;
}) {
  const set = (next: Partial<DraftGroup>) => onChange(fitRule({ ...g, ...next }));
  const setChoice = (id: string, next: Partial<DraftChoice>) => set({ choices: g.choices.map((c) => (c.id === id ? { ...c, ...next } : c)) });
  const named = namedChoices(g);
  const total = named.length || g.choices.length;
  const rule: Rule = g.max === 1 ? (g.min === 1 ? "one" : "maybe") : "many";
  const free = g.min === 0 ? named.filter((c) => !c.price.trim()) : [];
  // até onde dá para limitar: um a menos que o total, e o que já estava escolhido
  const upTo = [...new Set([...Array.from({ length: Math.max(1, total - 2) }, (_, i) => i + 2), ...(g.max < MAX_OPTION_CHOICES && g.max > 1 ? [g.max] : [])])].sort((a, b) => a - b);
  const atLeast = Array.from({ length: Math.max(g.min, Math.min(g.max, total)) }, (_, i) => i + 1);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
      <div>
        <label htmlFor={`og-${g.id}`} className="text-[12.5px] font-medium text-fg-2">
          Nome do grupo
        </label>
        <Input id={`og-${g.id}`} autoFocus={focusName} value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder={`Ex.: ${sampleName}`} maxLength={40} className="mt-1" />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <p className="text-[12.5px] font-medium text-fg-2">Quantos o cliente escolhe?</p>
        <Pills
          label="Quantos o cliente escolhe?"
          options={ADDON_RULES.map((r) => ({ value: r.key, text: r.label }))}
          value={rule}
          onPick={(key) => {
            const r = ADDON_RULES.find((x) => x.key === key)!;
            if (key !== rule) set({ min: r.min, max: r.max });
          }}
        />
        {rule === "many" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-[12.5px] text-fg-2">
              No máximo
              <Select value={g.max} onChange={(e) => set({ max: Number(e.target.value) })} className="pl-3! pr-8! text-[14px]!">
                <option value={MAX_OPTION_CHOICES}>Quantos quiser</option>
                {upTo.map((n) => (
                  <option key={n} value={n}>
                    Até {n}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1 text-[12.5px] text-fg-2">
              É obrigatório?
              <Select value={g.min} onChange={(e) => set({ min: Number(e.target.value) })} className="pl-3! pr-8! text-[14px]!">
                <option value={0}>Não</option>
                {atLeast.map((n) => (
                  <option key={n} value={n}>
                    Sim, pelo menos {n}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        )}
        <p className="text-[12.5px] text-fg-3">O cliente lê: “{ruleText({ min: g.min, max: g.max }, Math.max(1, total))}”</p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <div aria-hidden className={cn("flex items-end gap-1.5 text-[12px] text-fg-3", isOff && "max-sm:hidden")}>
          <span className="min-w-0 flex-1">Opção</span>
          <span className="w-[92px]">Preço a mais</span>
          {isOff && <span className="w-10 text-center">Tem</span>}
          <span className="w-7" />
        </div>
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {g.choices.map((c, k) => {
            const wrong = typedMoneyError(c.price, MAX_OPTION_PRICE);
            const off = isOff?.(c) ?? false;
            const label = c.name || `opção ${k + 1}`;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                <Input
                  aria-label={`Opção ${k + 1} de ${g.name || "grupo"}`}
                  value={c.name}
                  onChange={(e) => setChoice(c.id, { name: e.target.value })}
                  placeholder={`Ex.: ${sampleChoice}`}
                  maxLength={60}
                  className={cn("w-auto! min-w-0 flex-1 px-2.5!", isOff && "max-sm:basis-full", off && "text-fg-3!")}
                />
                <MoneyInput
                  aria-label={`Preço extra de ${label}`}
                  value={c.price}
                  onChange={(e) => setChoice(c.id, { price: e.target.value })}
                  placeholder="grátis"
                  aria-invalid={wrong ? true : undefined}
                  className="w-[92px] shrink-0 [&>span]:left-2.5! [&_input]:pl-[33px]! [&_input]:pr-1.5!"
                />
                {isOff && (
                  <span aria-hidden className="ml-auto text-[12px] text-fg-3 sm:hidden">
                    Tem
                  </span>
                )}
                {isOff && <HasSwitch on={!off} name={label} onChange={(on) => setChoice(c.id, { off: !on })} />}
                <button
                  type="button"
                  aria-label={`Remover ${label}`}
                  disabled={g.choices.length === 1}
                  onClick={() => set({ choices: g.choices.filter((x) => x.id !== c.id) })}
                  className="hit relative grid size-7 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:text-ink disabled:opacity-30"
                >
                  <X className="size-[18px]" />
                </button>
                {withMinutes && (
                  <Select aria-label={`Tempo a mais de ${label}`} value={c.minutes} onChange={(e) => setChoice(c.id, { minutes: Number(e.target.value) })} className="basis-full text-[14px]">
                    {MINUTE_STEPS.map((m) => (
                      <option key={m} value={m}>
                        {minuteLabel(m)}
                      </option>
                    ))}
                  </Select>
                )}
                {wrong && (
                  <p role="status" className="basis-full text-xs text-danger">
                    {wrong}
                  </p>
                )}
                {off && <p className="basis-full text-[12.5px] font-medium text-amber-deep">Acabou: o cliente não vê.</p>}
              </li>
            );
          })}
        </ul>
        {g.choices.length < MAX_OPTION_CHOICES && <AddLink onClick={() => set({ choices: [...g.choices, blankChoice()] })}>Adicionar opção</AddLink>}
        <FreeNote names={free.map((c) => c.name.trim())} />
      </div>
    </div>
  );
}

/** Tem/Acabou na linha da opção */
function HasSwitch({ on, name, onChange }: { on: boolean; name: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={`Tem ${name}`} onClick={() => onChange(!on)} className={cn("hit-y relative h-6 w-10 shrink-0 rounded-full transition-colors", on ? "bg-mint" : "bg-fg-3/45")}>
      <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring", on && "translate-x-4")} />
    </button>
  );
}
