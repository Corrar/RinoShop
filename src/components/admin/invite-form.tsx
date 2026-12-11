"use client";

import { useActionState, useState } from "react";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { safeAction } from "@/lib/safe-action";
import { InviteCard } from "./invite-card";
import type { InviteState } from "./invite-types";

type Category = { id: string; name: string };

export function InviteMerchantForm({
  action,
  categories,
  emailReady,
}: {
  action: (prev: InviteState, fd: FormData) => Promise<InviteState>;
  categories: Category[];
  emailReady: boolean;
}) {
  const [run] = useState(() => safeAction(action));
  const [formKey, setFormKey] = useState(0);
  return <InviteFormInner key={formKey} run={run} categories={categories} emailReady={emailReady} reset={() => setFormKey((k) => k + 1)} />;
}

function InviteFormInner({
  run,
  categories,
  emailReady,
  reset,
}: {
  run: (prev: InviteState, fd: FormData) => Promise<InviteState>;
  categories: Category[];
  emailReady: boolean;
  reset: () => void;
}) {
  const [state, formAction] = useActionState(run, null);
  if (state?.ok && state.invite)
    return (
      <div className="grid gap-4">
        <FormMessage state={state} />
        <InviteCard invite={state.invite} onDone={reset} />
      </div>
    );
  const e = state?.errors;
  return (
    <form action={formAction} className="grid gap-5" noValidate>
      <FormMessage state={state} />
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-fg-3">Responsável</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome completo" error={e?.ownerName}>
            <Input name="ownerName" required autoComplete="off" placeholder="Ex.: Ana Souza" />
          </Field>
          <Field label="WhatsApp" error={e?.ownerPhone} hint="com DDD">
            <Input name="ownerPhone" required inputMode="tel" placeholder="(18) 99999-9999" />
          </Field>
        </div>
        <Field label="E-mail (login)" error={e?.email}>
          <Input name="email" type="email" required inputMode="email" autoComplete="off" placeholder="ana@email.com" />
        </Field>
      </fieldset>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-fg-3">Loja</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome da loja" error={e?.storeName}>
            <Input name="storeName" required placeholder="Ex.: Lanchonete da Ana" />
          </Field>
          <Field label="Categoria" error={e?.categoryId}>
            <Select name="categoryId" required defaultValue="">
              <option value="" disabled>
                Escolha…
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Endereço" error={e?.address}>
            <Input name="address" required placeholder="Rua, número" />
          </Field>
          <Field label="Bairro" error={e?.neighborhood}>
            <Input name="neighborhood" required placeholder="Centro" />
          </Field>
        </div>
      </fieldset>
      {emailReady && (
        <Switch name="sendEmail" defaultChecked label="Enviar o convite também por e-mail" className="rounded-[14px] bg-sunken px-4 py-3" />
      )}
      <SubmitButton size="lg" pendingText="Criando loja…">
        Criar loja e gerar convite
      </SubmitButton>
    </form>
  );
}
