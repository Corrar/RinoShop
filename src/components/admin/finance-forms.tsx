"use client";

import { Trash2 } from "lucide-react";
import { ActionForm, ConfirmSubmit } from "./action-form";
import type { FormAction } from "./action-state";

/** Excluir despesa com confirmação */
export function DeleteExpense({ action, id, name }: { action: FormAction; id: string; name: string }) {
  return (
    <ActionForm action={action} hideMessage className="relative inline-flex min-w-0">
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit variant="ghost" size="icon" confirm={`Excluir ${name}?`} confirmLabel="Excluir">
        <Trash2 className="size-3.5" />
        <span className="sr-only">Excluir {name}</span>
      </ConfirmSubmit>
    </ActionForm>
  );
}
