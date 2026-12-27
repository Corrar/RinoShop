"use client";

import { Fragment, useRef, useState } from "react";
import { Check, Loader2, Minus, Plus, X } from "lucide-react";
import { MAX_OPTION_CHOICES, MAX_OPTION_MINUTES, MAX_OPTION_PRICE } from "@/lib/cart";
import { ADDON_RULES, checkAddonGroup, itemsText, newAddonId, oddPrice, ruleText, type AddonGroupInput } from "@/lib/addons";
import type { AddonExample } from "@/lib/addon-examples";
import type { AddonView } from "@/lib/addons-server";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import { Input, Select } from "@/components/ui/field";
import type { AddonResult } from "@/app/painel/produtos/adicionais/actions";
import { Wrong } from "../charge/ui";
import { MoneyInput } from "../fields";
import { Window, dark } from "./window";

type Row = { id: string; name: string; price: string; minutes: number };
/** O que está sendo digitado num grupo novo. Fica com a página: fechar a janela sem querer não perde nada */
export type GroupDraft = { name: string; min: number; max: number; rows: Row[]; /** veio de um modelo: pedir para conferir os preços */ example?: boolean };

const row = (over: Partial<Row> = {}): Row => ({ id: newAddonId(), name: "", price: "", minutes: 0, ...over });
export const emptyDraft = (): GroupDraft => ({ name: "", min: 0, max: MAX_OPTION_CHOICES, rows: [row(), row()] });
export const draftOf = (e: AddonExample): GroupDraft => ({
  name: e.name,
  min: e.min,
  max: e.max,
  rows: e.choices.map((c) => row({ name: c.name, price: c.price ? centsToInput(c.price) : "", minutes: c.minutes ?? 0 })),
  example: true,
});

const MINUTES = Array.from({ length: MAX_OPTION_MINUTES / 15 + 1 }, (_, i) => i * 15);
export const minutesText = (m: number) => (m < 60 ? `+${m} min` : m % 60 ? `+${Math.floor(m / 60)}h${m % 60}` : `+${m / 60}h`);

export function MinutesSelect({ value, onChange, name, className }: { value: number; onChange: (v: number) => void; name: string; className?: string }) {
  return (
    <Select aria-label={`Tempo a mais de ${name}`} value={value} onChange={(e) => onChange(Number(e.target.value))} className={className}>
      {MINUTES.map((m) => (
        <option key={m} value={m}>
          {m ? `${minutesText(m)} no horário` : "Não muda o tempo"}
        </option>
      ))}
    </Select>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const btn = "grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken disabled:opacity-25 [&_svg]:size-[18px]";
  return (
    <div role="group" aria-label={label} className="flex items-center rounded-full border-[1.5px] border-line-2">
      <button type="button" aria-label={`${label}: menos`} disabled={value <= min} onClick={() => onChange(value - 1)} className={btn}>
        <Minus />
      </button>
      <output aria-live="polite" className="w-7 text-center text-[16px] font-semibold tabular-nums text-ink">
        {value}
      </output>
      <button type="button" aria-label={`${label}: mais`} disabled={value >= max} onClick={() => onChange(value + 1)} className={btn}>
        <Plus />
      </button>
    </div>
  );
}

/** A regra em três botões; "vários" abre o número. `total` = quantas escolhas o grupo tem */
export function RuleField({ min, max, total, onChange }: { min: number; max: number; total: number; onChange: (r: { min: number; max: number }) => void }) {
  const now = max === 1 ? (min ? "one" : "maybe") : "many";
  const any = max >= MAX_OPTION_CHOICES;
  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <legend className="pb-2 text-[14px] font-semibold text-ink">Quantos o cliente escolhe?</legend>
      <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float">
        {ADDON_RULES.map((r) => (
          <label key={r.key} className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2">
            <input type="radio" name="addon-rule" checked={now === r.key} onChange={() => onChange({ min: r.min, max: r.max })} className="peer sr-only" />
            <span
              aria-hidden
              className={cn(
                "grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2",
                now === r.key ? "border-ink bg-ink text-on-ink" : "border-line-2",
              )}
            >
              {now === r.key && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <span className="text-[15px] font-medium text-ink">{r.label}</span>
          </label>
        ))}
        {now === "many" && (
          <div className="grid gap-3 px-4 py-3">
            <div role="group" aria-label="Tem limite?" className="grid grid-cols-2 gap-2">
              {[true, false].map((free) => (
                <button
                  key={String(free)}
                  type="button"
                  aria-pressed={any === free}
                  onClick={() => any !== free && onChange({ min, max: free ? MAX_OPTION_CHOICES : Math.max(3, min) })}
                  className={cn("h-11 rounded-full border-[1.5px] px-2 text-[14px] font-semibold transition-colors", any === free ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink")}
                >
                  {free ? "Quantos quiser" : "Até um número"}
                </button>
              ))}
            </div>
            {!any && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] text-fg-2">No máximo</span>
                <Stepper label="No máximo" value={max} min={Math.max(2, min)} max={MAX_OPTION_CHOICES - 1} onChange={(v) => onChange({ min, max: v })} />
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] leading-snug text-fg-2">
                No mínimo
                <span className="block text-[12.5px] text-fg-3">{min ? "Sem isso ele não faz o pedido" : "0 = só se quiser"}</span>
              </span>
              <Stepper label="No mínimo" value={min} min={0} max={Math.min(max, Math.max(1, total))} onChange={(v) => onChange({ min: v, max: Math.max(max, v) })} />
            </div>
          </div>
        )}
      </div>
      <p className="px-1 text-[13px] text-fg-2">
        O cliente lê: <b className="font-semibold text-ink">{ruleText({ min, max }, total > 1 ? total : MAX_OPTION_CHOICES)}</b>
      </p>
    </fieldset>
  );
}

/** "Bacon e Cheddar estão sem preço e saem de graça." */
export function FreeNote({ names }: { names: readonly string[] }) {
  if (!names.length) return null;
  return (
    <p role="status" className="text-[12.5px] leading-snug text-fg-2">
      {names.map((n, i) => (
        <Fragment key={i}>
          {i > 0 && (i === names.length - 1 ? " e " : ", ")}
          <b className="font-semibold text-ink">{n}</b>
        </Fragment>
      ))}{" "}
      {names.length === 1 ? "está sem preço e sai" : "estão sem preço e saem"} de graça.
    </p>
  );
}

const NameField = ({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string | null }) => (
  <div className="grid gap-2">
    <label htmlFor="grupo-nome" className="text-[14px] font-semibold text-ink">
      Nome do grupo
    </label>
    <Input id="grupo-nome" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Ex.: Adicionais" maxLength={40} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={error ? "grupo-nome-erro" : undefined} className="h-12! text-[16px]!" />
    <Wrong id="grupo-nome-erro">{error}</Wrong>
  </div>
);

type Send = (input: AddonGroupInput) => Promise<AddonResult | null>;
type Fail = { message: string; field?: string } | null;

/** Grupo novo, do zero ou de um modelo do ramo */
export function NewGroupSheet({ draft, onDraft, onSend, onClose, withMinutes, hasProducts }: { draft: GroupDraft; onDraft: (d: GroupDraft) => void; onSend: Send; onClose: () => void; withMinutes: boolean; /** sem item cadastrado não há onde escolher */ hasProducts: boolean }) {
  const [wrong, setWrong] = useState<Fail>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const set = (d: Partial<GroupDraft>) => {
    setWrong(null);
    onDraft({ ...draft, ...d });
  };
  const change = (id: string, over: Partial<Row>) => set({ rows: draft.rows.map((r) => (r.id === id ? { ...r, ...over } : r)) });
  const focusRow = (i: number, field = "[data-name]") => requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>(field)[i]?.focus());
  const add = () => {
    if (draft.rows.length >= MAX_OPTION_CHOICES) return;
    set({ rows: [...draft.rows, row()] });
    focusRow(draft.rows.length);
  };
  const fail = (f: NonNullable<Fail>) => {
    setWrong(f);
    const at = f.field?.startsWith("choice:") ? Number(f.field.slice(7)) : -1;
    if (f.field === "name") document.getElementById("grupo-nome")?.focus();
    else if (at >= 0) focusRow(at, typedMoneyError(draft.rows[at]?.price ?? "", MAX_OPTION_PRICE) ? "[inputmode=decimal]" : "[data-name]");
  };
  async function send() {
    if (busy) return;
    const input = { name: draft.name, min: draft.min, max: draft.max, choices: draft.rows.map((r) => ({ id: r.id, name: r.name, price: parseMoney(r.price), minutes: r.minutes || undefined })) };
    const check = checkAddonGroup(input);
    if (!check.ok) return fail(check);
    setBusy(true);
    const r = await onSend(check.value);
    setBusy(false);
    if (r && !r.ok) fail(r);
  }
  const named = draft.rows.filter((r) => r.name.trim());
  const filled = named.length;
  const cents = named.map((r) => parseMoney(r.price) || 0);
  const odd = named.filter((_, i) => oddPrice(cents[i], cents.filter((__, k) => k !== i)));
  return (
    <Window
      title="Novo grupo"
      note={draft.example ? "É só um começo: confira os nomes e os preços, e tire o que você não tem." : "Ex.: Adicionais, com Bacon, Cheddar e Ovo."}
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" onClick={send} disabled={busy} className={cn(dark, "flex-1")}>
          {busy && <Loader2 className="animate-spin" />}
          {hasProducts ? "Criar e escolher os itens" : "Criar grupo"}
        </button>
      }
    >
      <NameField value={draft.name} onChange={(name) => set({ name })} error={wrong?.field === "name" ? wrong.message : null} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <p id="grupo-lista" className="text-[14px] font-semibold text-ink">
          O que o cliente pode escolher <span className="font-normal text-fg-3">e quanto soma no preço</span>
        </p>
        <ul ref={list} aria-labelledby="grupo-lista" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {draft.rows.map((r, i) => {
            const bad = wrong?.field === `choice:${i}`;
            const name = r.name.trim() || `opção ${i + 1}`;
            return (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_112px_36px] items-center gap-2">
                <Input
                  data-name
                  aria-label={`Nome da opção ${i + 1}`}
                  value={r.name}
                  onChange={(e) => change(r.id, { name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    if (i === draft.rows.length - 1) add();
                    else focusRow(i + 1);
                  }}
                  placeholder={i === 0 ? "Ex.: Bacon" : i === 1 ? "Ex.: Cheddar" : "Nome"}
                  maxLength={60}
                  autoComplete="off"
                  aria-invalid={bad ? true : undefined}
                  className="h-12! text-[16px]!"
                />
                <MoneyInput
                  aria-label={`Preço de ${name}`}
                  value={r.price}
                  onChange={(e) => change(r.id, { price: e.target.value })}
                  placeholder="grátis"
                  maxLength={10}
                  aria-invalid={bad ? true : undefined}
                  className="[&_input]:h-12! [&_input]:pr-2! [&_input]:text-[16px]! [&_input]:tabular-nums"
                />
                <button type="button" aria-label={`Tirar ${name}`} disabled={draft.rows.length === 1} onClick={() => set({ rows: draft.rows.filter((x) => x.id !== r.id) })} className="hit relative grid size-9 place-items-center rounded-full text-fg-3 transition-colors hover:bg-sunken hover:text-ink disabled:opacity-25">
                  <X className="size-[18px]" />
                </button>
                {withMinutes && r.name.trim() && <MinutesSelect value={r.minutes} onChange={(minutes) => change(r.id, { minutes })} name={name} className="col-span-2 text-[16px]!" />}
                {bad && (
                  <div className="col-span-full">
                    <Wrong>{wrong?.message}</Wrong>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {draft.rows.length < MAX_OPTION_CHOICES ? (
          <button type="button" onClick={add} className="inline-flex h-11 items-center gap-1.5 justify-self-start rounded-full px-1 text-[14.5px] font-semibold text-ink underline-offset-4 hover:underline">
            <Plus className="size-[18px]" /> Mais um
          </button>
        ) : (
          <p className="text-[13px] text-fg-2">Cada grupo leva até {MAX_OPTION_CHOICES}. Crie outro grupo para o restante.</p>
        )}
        {draft.min === 0 && <FreeNote names={named.filter((r) => !r.price.trim()).map((r) => r.name.trim())} />}
        {odd.map((r) => (
          <p key={r.id} role="status" className="rounded-[14px] bg-amber-soft px-3 py-2.5 text-[13px] leading-snug text-amber-deep">
            {r.name.trim()} vai custar <b className="font-semibold">{money(parseMoney(r.price))}</b>. É isso mesmo?
          </p>
        ))}
      </div>
      <RuleField min={draft.min} max={draft.max} total={filled} onChange={set} />
      {wrong && wrong.field !== "name" && !wrong.field?.startsWith("choice:") && <Wrong>{wrong.message}</Wrong>}
    </Window>
  );
}

/** Nome e regra de um grupo que já existe (os adicionais se mudam no próprio cartão) */
export function EditGroupSheet({ group, onSend, onClose }: { group: AddonView; onSend: Send; onClose: () => void }) {
  const [v, setV] = useState({ name: group.name, min: group.min, max: group.max });
  const [wrong, setWrong] = useState<Fail>(null);
  const [busy, setBusy] = useState(false);
  const n = group.productIds.length;
  const same = v.name.trim() === group.name && v.min === group.min && v.max === group.max;
  async function send() {
    if (busy) return;
    if (same) return onClose();
    const input = { ...v, choices: group.choices.map((c) => ({ id: c.id, name: c.name, price: c.price, minutes: c.minutes })) };
    const check = checkAddonGroup(input);
    if (!check.ok) return setWrong(check);
    setBusy(true);
    const r = await onSend(input);
    setBusy(false);
    if (r && !r.ok && r.code !== "CONFIRM") setWrong(r);
  }
  return (
    <Window
      title="Nome e regra"
      note={n ? `Muda em ${itemsText(n)} de uma vez.` : undefined}
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" onClick={send} disabled={busy} className={cn(dark, "flex-1")}>
          {busy && <Loader2 className="animate-spin" />} Salvar
        </button>
      }
    >
      <NameField value={v.name} onChange={(name) => (setWrong(null), setV({ ...v, name }))} error={wrong?.field === "name" ? wrong.message : null} />
      <RuleField min={v.min} max={v.max} total={group.choices.length} onChange={(r) => (setWrong(null), setV({ ...v, ...r }))} />
      {wrong && wrong.field !== "name" && <Wrong>{wrong.message}</Wrong>}
    </Window>
  );
}
