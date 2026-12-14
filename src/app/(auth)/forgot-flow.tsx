"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Clock3, Inbox, Mail, RotateCw } from "lucide-react";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";
import { safeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { inboxFor } from "@/lib/inbox-link";
import { AuthCard, AuthHero } from "./auth-hero";
import { requestPasswordReset } from "./password-actions";
import type { AuthState } from "./actions";

const safeRequestReset = safeAction(requestPasswordReset);
const RESEND_WAIT = 30;

type FlowState = (NonNullable<AuthState> & { sentAt?: number; sends?: number; resendError?: string }) | null;

/** Pede o link; num reenvio que falha (ex.: limite), continua na tela de confirmação com o aviso */
async function request(prev: FlowState, fd: FormData): Promise<FlowState> {
  const r = await safeRequestReset(prev, fd);
  if (r?.ok) return { ...r, sentAt: Date.now(), sends: (prev?.ok ? (prev.sends ?? 1) : 0) + 1 };
  if (prev?.ok && fd.get("resend") === "1") return { ...prev, resendError: r?.message ?? "Não deu para reenviar agora. Tente de novo em instantes." };
  return r;
}

export function ForgotPasswordFlow() {
  const [state, action] = useActionState<FlowState, FormData>(request, null);
  // "Usar outro e-mail" volta para o formulário sem perder o que foi digitado
  const [dismissed, setDismissed] = useState<number | undefined>();
  const sent = state?.ok && state.sentAt !== dismissed ? state : null;

  if (sent) {
    return (
      <>
        <AuthHero eyebrow="Link enviado" title="Confira seu e-mail" text="Se houver uma conta com este e-mail, o link para criar uma nova senha já está a caminho." />
        <AuthCard>
          <Sent key={sent.sentAt} state={sent} action={action} onChangeEmail={() => setDismissed(sent.sentAt)} />
        </AuthCard>
      </>
    );
  }

  return (
    <>
      <AuthHero eyebrow="Acontece" title="Esqueceu a senha?" text="Informe o e-mail da sua conta e enviamos um link seguro para criar uma nova." />
      <AuthCard>
        <form action={action} className="grid gap-4" noValidate>
          <FormMessage state={state?.ok ? null : state} />
          <Field label="E-mail da conta" htmlFor="email" error={state?.ok ? undefined : state?.errors?.email}>
            <Input
              id="email"
              name="email"
              defaultValue={state?.values?.email}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="voce@email.com"
              required
              autoFocus={dismissed !== undefined}
              className="h-12"
            />
          </Field>
          <SubmitButton size="lg" className="w-full" pendingText="Enviando…">
            Enviar link
          </SubmitButton>
        </form>
      </AuthCard>
    </>
  );
}

function Sent({ state, action, onChangeEmail }: { state: NonNullable<FlowState>; action: (fd: FormData) => void; onChangeEmail: () => void }) {
  const email = state.values?.email ?? "";
  const inbox = inboxFor(email);
  const [left, setLeft] = useState(RESEND_WAIT);
  const titleRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    // leitores de tela anunciam a confirmação; o foco sai do botão que sumiu
    titleRef.current?.focus({ preventScroll: true });
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div role="status" aria-live="polite" className="grid gap-5">
      <div className="flex items-center gap-4">
        <span className="relative grid size-16 shrink-0 place-items-center rounded-[22px] bg-coral-soft text-coral pop-in">
          <Mail className="size-7" strokeWidth={1.9} />
          <span className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-mint text-white ring-[3px] ring-card pop-in [animation-delay:220ms]">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        </span>
        <div className="min-w-0 rise [--d:1]">
          <p ref={titleRef} tabIndex={-1} className="text-[13px] font-medium text-fg-3 outline-none">
            {state.sends && state.sends > 1 ? "Enviamos de novo para" : "Enviamos para"}
          </p>
          <p className="truncate text-[17px] font-semibold tracking-[-0.01em] text-ink" title={email}>
            {email}
          </p>
          <button type="button" onClick={onChangeEmail} className="mt-0.5 text-[13.5px] font-semibold text-coral hover:underline">
            Usar outro e-mail
          </button>
        </div>
      </div>

      {inbox && (
        <a href={inbox.href} target="_blank" rel="noopener noreferrer" className={buttonClass("coral", "lg", "w-full rise [--d:2]")}>
          {inbox.label} <ArrowUpRight className="size-[18px]" />
        </a>
      )}

      <ul className="grid gap-px overflow-hidden rounded-[20px] bg-line rise [--d:3]">
        <Tip icon={Clock3} title="Vale por 2 horas" text="e só funciona uma vez. Depois, é só pedir outro." />
        <Tip icon={Inbox} title="Não chegou?" text="Pode levar 1 minuto. Olhe também no spam e em Promoções." />
      </ul>

      <form action={action} className="grid gap-2 rise [--d:4]">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="resend" value="1" />
        <SubmitButton variant="secondary" size="lg" className="w-full tabular-nums" disabled={left > 0} pendingText="Reenviando…">
          <RotateCw className="size-4" />
          {left > 0 ? `Reenviar em 0:${String(left).padStart(2, "0")}` : "Reenviar link"}
        </SubmitButton>
        {state.resendError && <p className="text-center text-[13px] leading-snug text-danger">{state.resendError}</p>}
      </form>
    </div>
  );
}

function Tip({ icon: Icon, title, text }: { icon: typeof Clock3; title: string; text: string }) {
  return (
    <li className={cn("flex items-start gap-3 bg-sunken px-4 py-3.5")}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card text-ink">
        <Icon className="size-4" strokeWidth={2} />
      </span>
      <p className="text-[13.5px] leading-snug text-fg-2">
        <span className="font-semibold text-ink">{title}</span> {text}
      </p>
    </li>
  );
}
