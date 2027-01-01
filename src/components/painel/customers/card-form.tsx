"use client";

import { useState } from "react";
import { saveCustomer } from "@/app/painel/clientes/actions";
import { PendingButton, useActionForm } from "@/components/painel/fields";
import { useEntryExit } from "@/components/painel/nutrition/use-entry-exit";
import { GROW } from "@/components/painel/nutrition/use-grow";
import { useLiveErrors } from "@/components/painel/nutrition/use-live-errors";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import type { CardField } from "@/lib/client-card";
import { FIELD_MAX, fieldName, NOTE_MAX, type CardData } from "@/lib/clients/light-rules";
import { cn } from "@/lib/utils";
import { TermsSwitch } from "./terms-switch";

/** Sem rascunho automático no aparelho: sair com algo por salvar pergunta antes */
export function CardForm({ id, fields, note, data, ask }: { id: string; fields: readonly CardField[]; note: boolean; data: Pick<CardData, "fields" | "note"> | null; ask: boolean }) {
  const { state, pending, onSubmit } = useActionForm(saveCustomer);
  const { err, clear, done } = useLiveErrors(state?.errors);
  // o que mudou depois do último salvar
  const [dirty, setDirty] = useState(false);
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state?.ok) setDirty(false);
  }
  useEntryExit("/painel/clientes", { dirty, busy: pending, saved: false });

  return (
    <form onSubmit={onSubmit} onChange={(e) => (setDirty(true), clear((e.target as unknown as HTMLInputElement).name))} noValidate autoComplete="off" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <input type="hidden" name="id" value={id} />
      {fields.map((f) => (
        <Field key={f.key} label={f.label} error={err(fieldName(f.key))}>
          <Input name={fieldName(f.key)} defaultValue={data?.fields[f.key] ?? ""} placeholder={f.placeholder} maxLength={FIELD_MAX} className="text-[16px]" />
        </Field>
      ))}
      {note && (
        <Field label="Observação" error={err("note")}>
          <Textarea name="note" defaultValue={data?.note} maxLength={NOTE_MAX} rows={2} className={cn(GROW, "min-h-16! text-[16px]")} />
        </Field>
      )}
      {ask && <TermsSwitch one="cliente" error={err("terms")} />}
      {!dirty || !state?.ok ? <FormMessage state={done ? null : state} /> : null}
      <PendingButton pending={pending} pendingText="Salvando…" size="lg" variant={dirty ? "ink" : "secondary"} className="w-full">
        Salvar
      </PendingButton>
    </form>
  );
}
