"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { ActionForm, ConfirmSubmit } from "./action-form";
import type { FormAction } from "./action-state";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, PAYMENT_METHODS } from "@/lib/constants";
import { centsToInput, toDateInput } from "@/lib/format";

export type ExpenseValue = {
  id: string;
  description: string;
  category: string;
  amount: number;
  date: string | Date;
  recurring: boolean;
  notes: string;
};

export function ExpenseForm({ action, expense }: { action: FormAction; expense?: ExpenseValue | null }) {
  const editing = Boolean(expense);
  return (
    <ActionForm action={action} className="grid grid-cols-1 gap-3.5" key={expense?.id ?? "new"}>
      {(state) => (
        <>
          {expense && <input type="hidden" name="id" value={expense.id} />}
          <Field label="Descrição" error={state?.errors?.description}>
            <Input name="description" required defaultValue={expense?.description} placeholder="Ex.: Hospedagem do servidor" />
          </Field>
          <div className="grid grid-cols-2 items-start gap-3">
            <Field label="Categoria" error={state?.errors?.category}>
              <Select name="category" defaultValue={expense?.category ?? "INFRA"}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {EXPENSE_CATEGORY_LABEL[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Valor (R$)" error={state?.errors?.amount}>
              <Input name="amount" inputMode="decimal" required defaultValue={centsToInput(expense?.amount)} placeholder="0,00" />
            </Field>
          </div>
          <Field label="Data" error={state?.errors?.date}>
            <Input type="date" name="date" required defaultValue={toDateInput(expense?.date ?? new Date())} />
          </Field>
          <Switch name="recurring" label="Recorrente" description="Repete todo mês (ex.: hospedagem, domínio)" defaultChecked={expense?.recurring} />
          <Field label="Notas" error={state?.errors?.notes}>
            <Textarea name="notes" rows={2} className="min-h-16" defaultValue={expense?.notes} placeholder="Opcional" />
          </Field>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <SubmitButton pendingText="Salvando…">{editing ? "Salvar alterações" : "Lançar despesa"}</SubmitButton>
            {editing && (
              <Link href="/admin/financeiro?tab=despesas" className="px-3 text-[13px] text-fg-3 hover:text-fg">
                Cancelar edição
              </Link>
            )}
          </div>
        </>
      )}
    </ActionForm>
  );
}

export function ManualRevenueForm({ action }: { action: FormAction }) {
  return (
    <ActionForm action={action} className="grid grid-cols-1 gap-3.5">
      {(state) => (
        <>
          <Field label="Descrição" error={state?.errors?.description}>
            <Input name="description" required placeholder="Ex.: Patrocínio da Festa do Peão" />
          </Field>
          <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
            <Field label="Valor (R$)" error={state?.errors?.amount}>
              <Input name="amount" inputMode="decimal" required placeholder="0,00" />
            </Field>
            <Field label="Método" error={state?.errors?.method}>
              <Select name="method" defaultValue="PIX">
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m === "CARD" ? "Cartão" : m === "MANUAL" ? "Manual" : m === "BOLETO" ? "Boleto" : "PIX"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Data" error={state?.errors?.date} className="col-span-2 sm:col-span-1">
              <Input type="date" name="date" required defaultValue={toDateInput(new Date())} />
            </Field>
          </div>
          <Switch name="pending" label="Ainda não recebido" description="Fica como pendente em “A receber”." />
          <div>
            <SubmitButton pendingText="Lançando…">Lançar receita</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}

/** Excluir despesa com confirmação */
export function DeleteExpense({ action, id }: { action: FormAction; id: string }) {
  return (
    <ActionForm action={action} hideMessage className="relative inline-flex">
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit variant="ghost" size="icon" className="size-8 text-fg-3" confirm="Excluir?" confirmLabel="Excluir">
        <Trash2 className="size-3.5" />
        <span className="sr-only">Excluir</span>
      </ConfirmSubmit>
    </ActionForm>
  );
}
