"use client";

import { Trash2 } from "lucide-react";
import { ActionForm, ConfirmSubmit } from "./action-form";
import type { FormAction } from "./action-state";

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
