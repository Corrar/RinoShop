"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { safeAction } from "@/lib/safe-action";
import type { AuthState } from "../actions";
import { claimFirstAdmin } from "./actions";
import { PasswordInput } from "../auth-forms";

const safeClaim = safeAction(claimFirstAdmin);

export function ClaimAdminForm() {
  const [state, action] = useActionState<AuthState, FormData>(safeClaim, null);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="Código de ativação" htmlFor="token" error={state?.errors?.token} hint="O código que está na variável ADMIN_SETUP_TOKEN do servidor.">
        <PasswordInput id="token" name="token" autoComplete="off" invalid={Boolean(state?.errors?.token)} />
      </Field>
      <SubmitButton variant="ink" size="lg" className="h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!" pendingText="Conferindo…">
        Virar administrador
      </SubmitButton>
    </form>
  );
}
