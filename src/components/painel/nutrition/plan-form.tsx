"use client";

import { useState } from "react";
import { ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { savePlan } from "@/app/painel/pacientes/[id]/plano/actions";
import { Block } from "@/components/painel/charge/ui";
import { PendingButton, useActionForm } from "@/components/painel/fields";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { blankMeal, MEAL_MAX, MEALS_MAX, type Meal } from "@/lib/nutrition/meals";
import { cn } from "@/lib/utils";
import { useEntryExit } from "./use-entry-exit";
import { GROW, useGrow } from "./use-grow";
import { useLiveErrors } from "./use-live-errors";
import { VoidButton } from "./void-button";

export type PlanDraft = { day: string; meals: Meal[]; notes: string };
type Row = Meal & { key: number };

const ICON = "grid size-11 place-items-center rounded-full text-fg-2 transition-colors hover:bg-hover hover:text-ink [&_svg]:size-[18px]";

export function PlanForm({
  clientId,
  start,
  today,
  last,
  editing,
}: {
  clientId: string;
  start: PlanDraft;
  today: string;
  /** o último plano deste paciente, para copiar */
  last?: { meals: Meal[]; notes: string };
  editing?: { id: string; voided: boolean };
}) {
  const { state, pending, onSubmit } = useActionForm(savePlan);
  const { err, clear, done } = useLiveErrors(state?.errors);
  const [origin] = useState(start);
  const [day, setDay] = useState(start.day);
  const [notes, setNotes] = useState(start.notes);
  const [rows, setRows] = useState<Row[]>(() => start.meals.map((m, key) => ({ ...m, key })));
  const [voided, setVoided] = useState(false);
  const meals: Meal[] = rows.map(({ time, name, text, swap }) => ({ time, name, text, swap }));
  const saved = Boolean(state?.ok) || voided;
  const dirty = JSON.stringify({ day, meals, notes }) !== JSON.stringify({ day: origin.day, meals: origin.meals, notes: origin.notes });
  useEntryExit(`/painel/pacientes/${clientId}`, { dirty, busy: pending, saved });

  const advice = useGrow(notes);
  const nextKey = () => Math.max(-1, ...rows.map((r) => r.key)) + 1;
  const change = (key: number, patch: Partial<Meal>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const up = (i: number) => setRows((all) => [...all.slice(0, i - 1), all[i], all[i - 1], ...all.slice(i + 1)]);
  const written = rows.some((r) => r.text.trim() || r.swap.trim()) || notes.trim() !== "";

  function copyLast() {
    if (!last || (written && !window.confirm("Trocar o que está escrito pelo último plano?"))) return;
    const from = nextKey();
    setRows(last.meals.map((m, i) => ({ ...m, key: from + i })));
    setNotes(last.notes);
  }
  function remove(row: Row) {
    if ((row.text.trim() || row.swap.trim()) && !window.confirm("Tirar esta refeição?")) return;
    setRows((all) => all.filter((r) => r.key !== row.key));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <input type="hidden" name="clientId" value={clientId} />
      {editing && <input type="hidden" name="id" value={editing.id} />}
      <input type="hidden" name="meals" value={JSON.stringify(meals)} />

      <div className="grid grid-cols-[minmax(0,1fr)] items-end gap-3 sm:grid-cols-2">
        {/* fora do cartão, o erro precisa do vermelho mais escuro */}
        <Field label="Dia" error={err("day")} className="[&>p.text-danger]:text-danger-deep">
          <Input type="date" name="day" value={day} max={today} onChange={(e) => (setDay(e.target.value), clear("day"))} className="text-[16px]" />
        </Field>
        {last && (
          <Button type="button" variant="outline" className="h-11" onClick={copyLast}>
            <Copy className="size-4" aria-hidden /> Copiar do último plano
          </Button>
        )}
      </div>

      {rows.map((r, i) => (
        <MealCard key={r.key} meal={r} first={i === 0} onChange={(patch) => change(r.key, patch)} onUp={() => up(i)} onRemove={() => remove(r)} />
      ))}
      {rows.length < MEALS_MAX && (
        <Button type="button" variant="secondary" className="h-11" onClick={() => setRows([...rows, { ...blankMeal(), key: nextKey() }])}>
          <Plus className="size-4" aria-hidden /> Nova refeição
        </Button>
      )}

      <Block label="Orientações">
        <Field label="Orientações">
          <Textarea ref={advice} name="notes" value={notes} maxLength={MEAL_MAX.notes} rows={4} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: beber 2 litros de água por dia" className={cn(GROW, "min-h-32 text-[16px]")} />
        </Field>
      </Block>

      <FormMessage state={state?.ok || done ? null : state} />
      <PendingButton pending={pending || saved} pendingText="Salvando…" size="lg" variant="ink" className="w-full">
        {editing ? "Salvar correção" : "Salvar plano"}
      </PendingButton>
      {editing && <VoidButton clientId={clientId} {...editing} what="plano" onDone={() => setVoided(true)} />}
    </form>
  );
}

function MealCard({ meal, first, onChange, onUp, onRemove }: { meal: Meal; first: boolean; onChange: (patch: Partial<Meal>) => void; onUp: () => void; onRemove: () => void }) {
  const [swapping, setSwapping] = useState(false);
  const name = meal.name || "refeição";
  const [text, swap] = [useGrow(meal.text), useGrow(meal.swap)];
  return (
    <Block label={name}>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <Input aria-label="Nome da refeição" value={meal.name} maxLength={MEAL_MAX.name} placeholder="Refeição" onChange={(e) => onChange({ name: e.target.value })} className="text-[16px] font-semibold" />
        <Input type="time" aria-label={`Hora: ${name}`} value={meal.time} onChange={(e) => onChange({ time: e.target.value })} className="px-2.5 text-[16px]" />
      </div>
      <Textarea ref={text} aria-label={`O que comer: ${name}`} value={meal.text} maxLength={MEAL_MAX.text} rows={2} placeholder="O que comer e quanto" onChange={(e) => onChange({ text: e.target.value })} className={cn(GROW, "min-h-[76px] text-[16px]")} />
      {(swapping || meal.swap) && (
        <Field label="Pode trocar por">
          <Textarea ref={swap} value={meal.swap} maxLength={MEAL_MAX.swap} rows={2} autoFocus={swapping} onChange={(e) => onChange({ swap: e.target.value })} className={cn(GROW, "min-h-[76px] text-[16px]")} />
        </Field>
      )}
      <div className="-mb-2 flex items-center">
        {!swapping && !meal.swap && (
          <button type="button" onClick={() => setSwapping(true)} className="min-h-11 text-[14px] font-semibold text-ink">
            Pode trocar por
          </button>
        )}
        <span className="ml-auto flex">
          {!first && (
            <button type="button" aria-label={`Subir ${name}`} onClick={onUp} className={ICON}>
              <ArrowUp aria-hidden />
            </button>
          )}
          <button type="button" aria-label={`Tirar ${name}`} onClick={onRemove} className={ICON}>
            <Trash2 aria-hidden />
          </button>
        </span>
      </div>
    </Block>
  );
}
