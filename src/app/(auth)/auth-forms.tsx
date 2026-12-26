"use client";

import { useActionState, useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRight, Eye, EyeOff, Lock, Mail, Phone, UserRound, type LucideIcon } from "lucide-react";
import { keepValuesOnError } from "@/components/admin/action-state";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import Link from "next/link";
import { login, signup, type AuthState } from "./actions";
import { resetPassword } from "./password-actions";
import { safeAction } from "@/lib/safe-action";
import { weakPassword } from "@/lib/password-strength";
import { customerStore } from "@/components/site/cart/cart-storage";
import { useLocalStore } from "@/components/site/cart/local-store";
import { signupPrefill } from "./prefill";

const safeLogin = safeAction(login);
const safeSignup = safeAction(signup);
const safeReset = safeAction(resetPassword);

/* Campos minimalistas: fundo branco, contorno fino que fica preto no foco,
   ícone à esquerda e rótulo forte em cima. */
const authInput =
  "h-[46px]! rounded-[14px] border-[1.5px] border-line-2 bg-white pl-10 text-[15.5px] placeholder:text-[14px] hover:border-ink/30 sm:h-[52px]! sm:pl-11 sm:placeholder:text-[15px] " +
  "focus:border-ink focus:bg-white aria-[invalid=true]:border-danger";

/**
 * Envio dos formulários de conta. Depois de um erro, o que foi digitado fica nos campos (o React 19 limpa o
 * formulário a cada envio) e o foco vai ao primeiro campo marcado, ou à mensagem geral.
 */
export function useAuthForm(send: (prev: AuthState, fd: FormData) => Promise<AuthState>) {
  const [guard] = useState(() => keepValuesOnError(send));
  const [state, action] = useActionState<AuthState, FormData>(guard.action, null);
  const form = useRef<HTMLFormElement>(null);
  // ref com limpeza: o formulário pode sair da tela e voltar (Esqueci a senha)
  const formRef = useCallback(
    (el: HTMLFormElement) => {
      form.current = el;
      el.addEventListener("reset", guard.onReset);
      return () => {
        form.current = null;
        el.removeEventListener("reset", guard.onReset);
      };
    },
    [guard],
  );
  useEffect(() => {
    if (!state || state.ok || !form.current) return;
    const field = form.current.querySelector<HTMLElement>('[aria-invalid="true"]');
    (field ?? form.current.querySelector<HTMLElement>('[role="alert"]'))?.focus();
  }, [state]);
  return { state, action, formRef };
}

export function AuthField({
  id,
  label,
  icon: Icon,
  optional,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | string[] | null;
  children: ReactNode;
}) {
  const err = Array.isArray(error) ? error[0] : error;
  const errId = `${id}-erro`;
  // liga a mensagem ao campo (o leitor de tela lê o erro junto com o rótulo)
  useEffect(() => {
    const input = document.getElementById(id);
    if (!input) return;
    if (err) input.setAttribute("aria-describedby", errId);
    else input.removeAttribute("aria-describedby");
  }, [id, err, errId]);
  return (
    <div className="grid gap-1.5 sm:gap-2">
      <label htmlFor={id} className="flex items-center gap-2 text-[13px] sm:text-[14px] font-semibold text-ink">
        {label}
        {optional && (
          <span className="inline-flex h-5 items-center rounded-full border border-ink/25 px-2 text-[11px] font-medium text-fg-2">
            opcional
          </span>
        )}
      </label>
      <div className="group relative">
        <Icon
          aria-hidden
          className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-[17px] sm:left-4 -translate-y-1/2 text-fg-3 transition-colors group-focus-within:text-ink"
        />
        {children}
      </div>
      {err ? (
        <p id={errId} className="text-[12.5px] text-danger">
          {err}
        </p>
      ) : (
        hint
      )}
    </div>
  );
}

export function AuthInput({ className, ...props }: ComponentProps<"input">) {
  return <Input className={cn(authInput, className)} {...props} />;
}

/** força da senha: 0 vazia · 1 curta · 2 ok · 3 forte · 4 fácil de adivinhar */
function strength(pw: string) {
  if (!pw) return 0;
  if (pw.length < 8) return 1;
  if (weakPassword(pw)) return 4;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return pw.length >= 12 || kinds >= 3 ? 3 : 2;
}
const LEVELS = [
  { label: "Mínimo de 8 caracteres", bar: "w-0", tone: "text-fg-3" },
  { label: "Curta demais", bar: "w-1/4 bg-coral", tone: "text-coral" },
  { label: "Boa senha", bar: "w-3/5 bg-ink/60", tone: "text-fg-2" },
  { label: "Senha forte", bar: "w-full bg-ink", tone: "text-ink" },
  // 12345678, senha123…: o servidor recusa, o medidor avisa antes
  { label: "Fácil de adivinhar", bar: "w-1/4 bg-coral", tone: "text-coral" },
];

export function PasswordInput({
  id,
  name,
  autoComplete,
  invalid,
  onValue,
  className,
}: {
  id: string;
  name: string;
  autoComplete: string;
  invalid?: boolean;
  onValue?: (v: string) => void;
  className?: string;
}) {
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
        onChange={onValue && ((e) => onValue(e.target.value))}
        className={cn("h-12 pr-12", className)}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
        aria-label={show ? "Ocultar senha" : "Mostrar senha"}
      >
        {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
      </button>
    </div>
  );
}

/** Barra fina de força da senha (como as barras de uso do perfil) */
function StrengthMeter({ value }: { value: string }) {
  const lv = LEVELS[strength(value)];
  return (
    <div className="grid gap-1.5" aria-live="polite">
      <div className="h-1 overflow-hidden rounded-full bg-line-2">
        <div className={cn("h-full rounded-full transition-[width,background-color] duration-300 ease-soft", lv.bar)} />
      </div>
      <p className={cn("text-[12.5px]", lv.tone)}>{lv.label}</p>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const { state, action, formRef } = useAuthForm(safeLogin);
  return (
    <form ref={formRef} action={action} className="grid gap-3.5 sm:gap-5" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage state={state} />
      <AuthField id="email" label="E-mail" icon={Mail} error={state?.errors?.email}>
        <AuthInput
          id="email"
          name="email"
          defaultValue={state?.values?.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="voce@email.com"
          required
          aria-invalid={Boolean(state?.errors?.email) || undefined}
        />
      </AuthField>
      <AuthField id="password" label="Senha" icon={Lock} error={state?.errors?.password}>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          invalid={Boolean(state?.errors?.password)}
          className={authInput}
        />
      </AuthField>
      <Link href="/esqueci-senha" className="-mb-1 -mt-2 inline-flex sm:-mb-1.5 sm:-mt-3.5 min-h-8 items-center justify-self-end text-[13px] font-semibold text-coral hover:underline hover:underline-offset-4">
        Esqueci minha senha
      </Link>
      <SubmitButton variant="ink" size="lg" className="h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!" pendingText="Entrando…">
        Entrar <ArrowRight className="size-[18px]" />
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token, cta }: { token: string; cta: string }) {
  const { state, action, formRef } = useAuthForm(safeReset);
  return (
    <form ref={formRef} action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <Field label="Nova senha" htmlFor="password" error={state?.errors?.password} hint="Pelo menos 8 caracteres.">
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={Boolean(state?.errors?.password)} />
      </Field>
      <Field label="Repita a senha" htmlFor="confirm" error={state?.errors?.confirm}>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={Boolean(state?.errors?.confirm)} />
      </Field>
      <SubmitButton variant="ink" size="lg" className="h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!" pendingText="Salvando…">
        {cta}
      </SubmitButton>
    </form>
  );
}

/** fromOrder: veio de um pedido feito sem conta (o nome e o WhatsApp já estão na sacola deste aparelho) */
export function SignupForm({ next, fromOrder = false }: { next?: string; fromOrder?: boolean }) {
  const { state, action, formRef } = useAuthForm(safeSignup);
  const [pw, setPw] = useState("");
  // sai do aparelho, nunca da URL. Entra como valor inicial (defaultValue) depois da hidratação: o
  // navegador só mostra no campo em que a pessoa ainda não mexeu
  const customer = useLocalStore(customerStore);
  const seed = fromOrder ? signupPrefill(customer) : null;
  return (
    <form ref={formRef} action={action} className="grid gap-3.5 sm:gap-5" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage state={state} />
      <AuthField id="name" label="Nome" icon={UserRound} error={state?.errors?.name}>
        <AuthInput
          id="name"
          name="name"
          defaultValue={state?.values?.name ?? seed?.name}
          autoComplete="name"
          autoCapitalize="words"
          placeholder="Como podemos te chamar?"
          required
          aria-invalid={Boolean(state?.errors?.name) || undefined}
        />
      </AuthField>
      <AuthField id="email" label="E-mail" icon={Mail} error={state?.errors?.email}>
        <AuthInput
          id="email"
          name="email"
          defaultValue={state?.values?.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="voce@email.com"
          required
          aria-invalid={Boolean(state?.errors?.email) || undefined}
        />
      </AuthField>
      <AuthField
        id="phone"
        label="WhatsApp"
        icon={Phone}
        optional
        error={state?.errors?.phone}
        hint={
          <p className="text-[12px] text-fg-3 sm:text-[12.5px]">
            {seed?.phone ? "Preenchemos com os dados do seu pedido. Confira e mude se precisar." : "Para a loja falar com você sobre o pedido."}
          </p>
        }
      >
        <AuthInput
          id="phone"
          name="phone"
          defaultValue={state?.values?.phone ?? seed?.phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="(18) 99999-0000"
          aria-invalid={Boolean(state?.errors?.phone) || undefined}
        />
      </AuthField>
      <AuthField id="password" label="Senha" icon={Lock} error={state?.errors?.password} hint={<StrengthMeter value={pw} />}>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          invalid={Boolean(state?.errors?.password)}
          onValue={setPw}
          className={authInput}
        />
      </AuthField>
      <SubmitButton variant="ink" size="lg" className="mt-1 h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!" pendingText="Criando conta…">
        Criar minha conta <ArrowRight className="size-[18px]" />
      </SubmitButton>
    </form>
  );
}
