"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { currentPushEndpoint } from "@/components/painel/order-sound";
import { changePassword, deleteAccount, updateAccount, type ProfileState } from "./actions";
import { useAuthForm } from "@/app/(auth)/auth-forms";
import { requestPasswordReset } from "@/app/(auth)/password-actions";
import type { AuthState } from "@/app/(auth)/actions";
import { safeAction } from "@/lib/safe-action";
import { phoneDigits } from "@/lib/utils";

const safeUpdateAccount = safeAction(updateAccount);
const safeChangePassword = safeAction(changePassword);
const safeRequestReset = safeAction(requestPasswordReset);
const safeDeleteAccount = safeAction(deleteAccount);

/** (18) 99999-0000 */
function formatPhone(digits: string | null) {
  const d = phoneDigits(digits);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

export function AccountForm({ name, email, phone }: { name: string; email: string; phone: string | null }) {
  const [state, action] = useActionState<ProfileState, FormData>(safeUpdateAccount, null);
  // Campos controlados: o React limpa o formulário depois da action, e um erro de validação
  // não pode apagar o que a pessoa digitou.
  const [nameValue, setNameValue] = useState(name);
  const [phoneValue, setPhoneValue] = useState(() => formatPhone(phone));
  return (
    <form action={action} className="grid gap-3 sm:gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="Nome" htmlFor="name" error={state?.errors?.name}>
        <Input id="name" name="name" autoComplete="name" value={nameValue} onChange={(e) => setNameValue(e.target.value)} required aria-invalid={Boolean(state?.errors?.name) || undefined} />
      </Field>
      <Field label="E-mail" htmlFor="email" hint="O e-mail é usado para entrar e não pode ser alterado aqui.">
        <Input id="email" value={email} readOnly disabled />
      </Field>
      <Field label="WhatsApp" htmlFor="phone" hint="As lojas usam para falar com você sobre o pedido." error={state?.errors?.phone}>
        <Input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="(18) 99999-0000"
          value={phoneValue}
          onChange={(e) => setPhoneValue(e.target.value)}
          aria-invalid={Boolean(state?.errors?.phone) || undefined}
        />
      </Field>
      <SubmitButton variant="coral" className="w-full sm:w-auto sm:justify-self-start sm:px-6" pendingText="Salvando…">
        Salvar alterações
      </SubmitButton>
    </form>
  );
}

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
        className="pr-12"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="hit absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
        aria-label={show ? "Ocultar senha" : "Mostrar senha"}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** Conta criada com Google/Apple: a senha nasce por um link no e-mail (prova que o e-mail é seu) */
export function CreatePasswordForm({ email }: { email: string }) {
  const [state, action] = useActionState<AuthState, FormData>(safeRequestReset, null);
  return (
    <form action={action} className="grid gap-3" noValidate>
      <p className="text-[13px] sm:text-[14px] leading-snug text-fg-2">
        Você entra com Google ou Apple. Se quiser entrar também com e-mail e senha, enviamos um link para{" "}
        <span className="font-semibold text-ink">{email}</span> criar a sua.
      </p>
      <FormMessage state={state?.ok ? { ok: true, message: "Link enviado. Confira seu e-mail (vale por 2 horas)." } : state} />
      <input type="hidden" name="email" value={email} />
      <SubmitButton variant="secondary" className="w-full sm:w-auto sm:justify-self-start sm:px-6" pendingText="Enviando…">
        Enviar link para criar senha
      </SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const { state, action, formRef } = useAuthForm(safeChangePassword);
  return (
    <form ref={formRef} action={action} className="grid gap-3 sm:gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="Senha atual" htmlFor="current" error={state?.errors?.current}>
        <PasswordInput id="current" name="current" autoComplete="current-password" invalid={Boolean(state?.errors?.current)} />
      </Field>
      <Field label="Nova senha" htmlFor="next" hint="Mínimo de 8 caracteres" error={state?.errors?.next}>
        <PasswordInput id="next" name="next" autoComplete="new-password" invalid={Boolean(state?.errors?.next)} />
      </Field>
      <Field label="Confirme a nova senha" htmlFor="confirm" error={state?.errors?.confirm}>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={Boolean(state?.errors?.confirm)} />
      </Field>
      <SubmitButton variant="coral" className="w-full sm:w-auto sm:justify-self-start sm:px-6" pendingText="Alterando…">
        Alterar senha
      </SubmitButton>
    </form>
  );
}

/** LGPD: excluir a própria conta (senha, se tiver, + digitar EXCLUIR). Lojista: a loja fecha junto. */
export function DeleteAccountForm({ hasPassword = true, withStore = false }: { hasPassword?: boolean; withStore?: boolean }) {
  const { state, action, formRef } = useAuthForm(safeDeleteAccount);
  const [open, setOpen] = useState(false);
  // este aparelho também para de receber os avisos feitos sem conta
  const [endpoint, setEndpoint] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void currentPushEndpoint().then((e) => setEndpoint(e ?? "")).catch(() => {});
        }}
        className="hit relative inline-flex h-9 sm:h-10 items-center gap-2 rounded-full border border-line-2 px-4 text-[13px] sm:text-[14px] font-medium text-danger transition-colors hover:bg-coral-soft"
      >
        <Trash2 className="size-4" /> {withStore ? "Quero excluir minha conta e a loja" : "Quero excluir minha conta"}
      </button>
    );
  }
  return (
    <form ref={formRef} action={action} className="grid gap-3 sm:gap-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="endpoint" value={endpoint} />
      {hasPassword && (
        <Field label="Sua senha" htmlFor="del-password" error={state?.errors?.password}>
          <PasswordInput id="del-password" name="password" autoComplete="current-password" invalid={Boolean(state?.errors?.password)} />
        </Field>
      )}
      <Field label="Digite EXCLUIR para confirmar" htmlFor="del-confirm" error={state?.errors?.confirm}>
        <Input
          id="del-confirm"
          name="confirm"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          aria-invalid={Boolean(state?.errors?.confirm) || undefined}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton variant="danger" className="w-full sm:w-auto sm:px-6" pendingText="Excluindo…">
          {withStore ? "Excluir conta e loja" : "Excluir minha conta"}
        </SubmitButton>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex h-11 w-full items-center justify-center rounded-full px-5 text-[13px] sm:text-[14px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink sm:w-auto"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
