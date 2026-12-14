"use client";

import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import type { ActionState } from "./action-state";
import { PendingButton, useActionForm } from "./fields";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

function formatPhone(d: string | null) {
  const s = (d ?? "").replace(/\D/g, "");
  if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
  if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
  return s;
}

export function ProfileForm({
  user,
  action,
}: {
  user: { name: string; email: string; phone: string | null };
  action: Action;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field label="Seu nome" htmlFor="name" error={err("name")}>
        <Input id="name" name="name" defaultValue={user.name} autoComplete="name" required />
      </Field>
      <Field label="E-mail de acesso" htmlFor="account-email" hint="Para trocar o e-mail, fale com o suporte.">
        <Input id="account-email" value={user.email} disabled readOnly />
      </Field>
      <Field label="Celular" htmlFor="phone" error={err("phone")}>
        <Input id="phone" name="phone" inputMode="tel" defaultValue={formatPhone(user.phone)} placeholder="(18) 99876-5432" />
      </Field>
      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Salvando…" className="w-full sm:w-fit">
        Salvar dados
      </PendingButton>
    </form>
  );
}

export function PasswordForm({ action }: { action: Action }) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  return (
    <form
      onSubmit={(e) => {
        onSubmit(e);
      }}
      key={state?.ok ? "ok" : "form"}
      className="grid gap-4"
    >
      <Field label="Senha atual" htmlFor="current" error={err("current")}>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Nova senha" htmlFor="password" error={err("password")} hint="Mínimo de 8 caracteres.">
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
        </Field>
        <Field label="Repita a nova senha" htmlFor="confirm" error={err("confirm")}>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
      </div>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" pendingText="Alterando…" className="w-full sm:w-fit">
        Alterar senha
      </PendingButton>
    </form>
  );
}
