"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import Link from "next/link";
import { login, signup, type AuthState } from "./actions";
import { requestPasswordReset, resetPassword } from "./password-actions";
import { safeAction } from "@/lib/safe-action";

const safeLogin = safeAction(login);
const safeSignup = safeAction(signup);
const safeRequestReset = safeAction(requestPasswordReset);
const safeReset = safeAction(resetPassword);

function PasswordInput({ id, name, autoComplete, invalid }: { id: string; name: string; autoComplete: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        required
        aria-invalid={invalid || undefined}
        className="h-12 pr-12"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
        aria-label={show ? "Ocultar senha" : "Mostrar senha"}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState<AuthState, FormData>(safeLogin, null);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage state={state} />
      <Field label="E-mail" htmlFor="email" error={state?.errors?.email}>
        <Input
          id="email"
          name="email"
          defaultValue={state?.values?.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="voce@email.com"
          required
          aria-invalid={Boolean(state?.errors?.email) || undefined}
          className="h-12"
        />
      </Field>
      <Field label="Senha" htmlFor="password" error={state?.errors?.password}>
        <PasswordInput id="password" name="password" autoComplete="current-password" invalid={Boolean(state?.errors?.password)} />
      </Field>
      <Link href="/esqueci-senha" className="-mt-1 justify-self-end text-[13px] font-medium text-fg-2 hover:text-ink hover:underline">
        Esqueci minha senha
      </Link>
      <SubmitButton size="lg" className="w-full" pendingText="Entrando…">
        Entrar
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState<AuthState, FormData>(safeRequestReset, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="E-mail da conta" htmlFor="email" error={state?.errors?.email}>
        <Input
          id="email"
          name="email"
          defaultValue={state?.values?.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="voce@email.com"
          required
          className="h-12"
        />
      </Field>
      <SubmitButton size="lg" className="w-full" pendingText="Enviando…">
        Enviar link
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token, cta }: { token: string; cta: string }) {
  const [state, action] = useActionState<AuthState, FormData>(safeReset, null);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <Field label="Nova senha" htmlFor="password" error={state?.errors?.password} hint="Pelo menos 8 caracteres.">
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={Boolean(state?.errors?.password)} />
      </Field>
      <Field label="Repita a senha" htmlFor="confirm" error={state?.errors?.confirm}>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={Boolean(state?.errors?.confirm)} />
      </Field>
      <SubmitButton size="lg" className="w-full" pendingText="Salvando…">
        {cta}
      </SubmitButton>
    </form>
  );
}

export function SignupForm({ next }: { next?: string }) {
  const [state, action] = useActionState<AuthState, FormData>(safeSignup, null);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage state={state} />
      <Field label="Nome" htmlFor="name" error={state?.errors?.name}>
        <Input
          id="name"
          name="name"
          defaultValue={state?.values?.name}
          autoComplete="name"
          placeholder="Como podemos te chamar?"
          required
          aria-invalid={Boolean(state?.errors?.name) || undefined}
          className="h-12"
        />
      </Field>
      <Field label="E-mail" htmlFor="email" error={state?.errors?.email}>
        <Input
          id="email"
          name="email"
          defaultValue={state?.values?.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="voce@email.com"
          required
          aria-invalid={Boolean(state?.errors?.email) || undefined}
          className="h-12"
        />
      </Field>
      <Field label="WhatsApp (opcional)" htmlFor="phone" error={state?.errors?.phone}>
        <Input
          id="phone"
          name="phone"
          defaultValue={state?.values?.phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="(18) 99999-0000"
          aria-invalid={Boolean(state?.errors?.phone) || undefined}
          className="h-12"
        />
      </Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 8 caracteres" error={state?.errors?.password}>
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={Boolean(state?.errors?.password)} />
      </Field>
      <SubmitButton size="lg" variant="coral" className="mt-2 w-full" pendingText="Criando conta…">
        Criar minha conta
      </SubmitButton>
    </form>
  );
}
