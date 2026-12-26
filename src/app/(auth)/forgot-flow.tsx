"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Clock3, Inbox, Mail, RotateCw } from "lucide-react";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";
import { safeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { inboxFor } from "@/lib/inbox-link";
import { AuthCard, AuthHero } from "./auth-hero";
import { AuthField, AuthInput, useAuthForm } from "./auth-forms";
import { requestPasswordReset } from "./password-actions";
import { SketchLetter, SketchUnderline } from "./sketch-letter";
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
  const { state: result, action, formRef } = useAuthForm(request);
  const state: FlowState = result;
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
        <form ref={formRef} action={action} className="grid gap-3.5 sm:gap-5" noValidate>
          <FormMessage state={state?.ok ? null : state} />
          <AuthField id="email" label="E-mail da conta" icon={Mail} error={state?.ok ? undefined : state?.errors?.email}>
            <AuthInput
              id="email"
              name="email"
              defaultValue={state?.values?.email}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="voce@email.com"
              required
              autoFocus={dismissed !== undefined}
              aria-invalid={!state?.ok && state?.errors?.email ? true : undefined}
            />
          </AuthField>
          <SubmitButton variant="ink" size="lg" className="h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!" pendingText="Enviando…">
            Enviar link <ArrowRight className="size-[18px]" />
          </SubmitButton>
        </form>
        <Steps />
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
      <div className="grid justify-items-center rounded-[22px] bg-[#f4f4f2] px-4 pt-4 pb-5 text-center">
        <SketchLetter key={state.sends} className="h-auto w-full max-w-[236px]" />
        <p ref={titleRef} tabIndex={-1} className="mt-2 text-[13px] font-medium text-fg-3 outline-none">
          {state.sends && state.sends > 1 ? "Enviamos de novo para" : "Enviamos para"}
        </p>
        <p className="relative mt-0.5 max-w-full px-1" title={email}>
          <span className="block truncate text-[17px] font-semibold tracking-[-0.01em] text-ink">{email}</span>
          <SketchUnderline className="absolute inset-x-0 -bottom-1.5 h-2 w-full" />
        </p>
        <button type="button" onClick={onChangeEmail} className="mt-3 text-[13.5px] font-semibold text-coral hover:underline">
          Usar outro e-mail
        </button>
      </div>

      {inbox && (
        <a href={inbox.href} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "lg", "h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]! rise [--d:2]")}>
          {inbox.label} <ArrowUpRight className="size-[18px]" />
        </a>
      )}

      <ul className="grid divide-y divide-line-2 rounded-[18px] border-[1.5px] border-line-2 rise [--d:3]">
        <Tip icon={Clock3} title="Vale por 2 horas" text="e só funciona uma vez. Depois, é só pedir outro." />
        <Tip icon={Inbox} title="Não chegou?" text="Pode levar 1 minuto. Olhe também no spam e em Promoções." />
      </ul>

      <form action={action} className="grid gap-2 rise [--d:4]">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="resend" value="1" />
        <SubmitButton variant="outline" size="lg" className="h-[46px]! w-full tabular-nums sm:h-[52px]!" disabled={left > 0} pendingText="Reenviando…">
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
    <li className={cn("flex items-start gap-3 px-4 py-3.5")}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
        <Icon className="size-4" strokeWidth={2} />
      </span>
      <p className="pt-1 text-[13.5px] leading-snug text-fg-2">
        <span className="font-semibold text-ink">{title}</span> {text}
      </p>
    </li>
  );
}

const STEPS = ["Você pede o link aqui", "Abre o e-mail que mandamos", "Cria a senha nova"];

/** Como funciona, em três passos: o primeiro (este) aparece cheio */
function Steps() {
  return (
    <ol className="mt-6 grid grid-cols-3 gap-3 border-t border-line-2 pt-5 sm:mt-8 sm:pt-6" aria-label="Como funciona">
      {STEPS.map((t, i) => (
        <li key={t} className="relative grid content-start gap-2.5">
          {i < STEPS.length - 1 && <span aria-hidden="true" className="absolute left-9 right-0 top-[13px] h-px bg-line-2" />}
          <span
            className={cn(
              "grid size-7 place-items-center rounded-full text-[12.5px] font-semibold tabular-nums",
              i === 0 ? "bg-ink text-on-ink" : "border-[1.5px] border-ink/25 text-ink",
            )}
          >
            {i + 1}
          </span>
          <span className="text-[12.5px] leading-snug text-fg-2">{t}</span>
        </li>
      ))}
    </ol>
  );
}
