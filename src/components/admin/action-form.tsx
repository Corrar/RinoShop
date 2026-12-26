"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { safeAction } from "@/lib/safe-action";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { useNotifiedAction } from "./action-notice";
import { keepValuesOnError, type ActionState, type FormAction } from "./action-state";

const nothing = () => false;

/**
 * Formulário ligado a uma server action: o erro fica nele (FormMessage) e o que deu certo sai no
 * aviso flutuante, porque o formulário pode sumir da tela com a resposta.
 * `children` pode ser função para receber o estado (erros por campo).
 */
export function ActionForm({
  action,
  children,
  className,
  messageClassName,
  onSuccess,
  hideMessage,
  goTo,
}: {
  action: FormAction;
  children: ReactNode | ((state: ActionState, pending: boolean) => ReactNode);
  className?: string;
  messageClassName?: string;
  onSuccess?: () => void;
  /** sem lugar para o erro no formulário: ele também sai no aviso flutuante */
  hideMessage?: boolean;
  /** para onde ir quando dá certo (mesma página: a rolagem fica onde está) */
  goTo?: string | (() => void);
}) {
  const guard = useMemo(() => keepValuesOnError(safeAction(action)), [action]);
  const [state, formAction, pending] = useNotifiedAction(guard.action, { onScreen: hideMessage ? nothing : undefined, goTo });
  const last = useRef<ActionState>(null);
  useEffect(() => {
    if (state && state !== last.current) {
      last.current = state;
      if (state.ok) onSuccess?.();
    }
  }, [state, onSuccess]);
  // erro do servidor: o formulário não se limpa (o React chama form.reset() depois da action)
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    form.addEventListener("reset", guard.onReset);
    return () => form.removeEventListener("reset", guard.onReset);
  }, [guard]);
  return (
    <form ref={formRef} action={formAction} className={className}>
      {typeof children === "function" ? children(state, pending) : children}
      {!hideMessage && state && !state.ok && state.message && (
        <div className={cn("mt-3", messageClassName)}>
          <FormMessage state={state} />
        </div>
      )}
    </form>
  );
}

/** Botão de envio que, se `confirm` for passado, pede confirmação antes. */
export function ConfirmSubmit({
  children,
  confirm,
  confirmLabel = "Confirmar",
  variant = "secondary",
  confirmVariant = "danger",
  size = "sm",
  className,
  disabled,
}: {
  children: ReactNode;
  confirm?: ReactNode;
  confirmLabel?: string;
  variant?: ButtonVariant;
  confirmVariant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const { pending } = useFormStatus();
  // ao terminar o envio, volta ao botão normal (ajuste de estado durante o render)
  const [wasPending, setWasPending] = useState(false);
  if (pending !== wasPending) {
    setWasPending(pending);
    if (!pending) setAsking(false);
  }
  if (!confirm) {
    return (
      <Button type="submit" variant={variant} size={size} className={className} disabled={pending || disabled}>
        {pending && <Loader2 className="size-3.5 animate-spin" />}
        {children}
      </Button>
    );
  }
  if (!asking) {
    return (
      <Button type="button" variant={variant} size={size} className={className} disabled={disabled} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-[20px] bg-card shadow-float py-1 pl-3 pr-1 text-left text-[12.5px] text-fg animate-fade-up">
      <span className="min-w-0 [overflow-wrap:anywhere]">{confirm}</span>
      <Button type="submit" variant={confirmVariant} size="sm" className="h-7 px-3 text-xs" disabled={pending}>
        {pending && <Loader2 className="size-3 animate-spin" />}
        {confirmLabel}
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={() => setAsking(false)}>
        Cancelar
      </Button>
    </span>
  );
}

/**
 * Ação de um clique (ex.: "Aprovar", "Estornar") com campos ocultos,
 * confirmação opcional e mensagem curta de retorno.
 */
export function ActionButton({
  action,
  fields,
  children,
  confirm,
  confirmLabel,
  variant = "secondary",
  confirmVariant,
  size = "sm",
  className,
  disabled,
  inlineMessage = true,
  goTo,
}: {
  action: FormAction;
  fields: Record<string, string | number | boolean | null | undefined>;
  children: ReactNode;
  confirm?: ReactNode;
  confirmLabel?: string;
  variant?: ButtonVariant;
  confirmVariant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  disabled?: boolean;
  /** o erro aparece ao lado do botão; senão, no aviso flutuante. O que deu certo sai sempre no aviso */
  inlineMessage?: boolean;
  /** para onde ir quando dá certo */
  goTo?: string | (() => void);
}) {
  const safe = useMemo(() => safeAction(action), [action]);
  const [state, formAction] = useNotifiedAction(safe, { onScreen: inlineMessage ? undefined : nothing, goTo });
  return (
    <form action={formAction} className={cn("relative inline-flex flex-wrap items-center gap-2", className)}>
      {Object.entries(fields).map(([k, v]) =>
        v == null ? null : <input key={k} type="hidden" name={k} value={String(v)} />,
      )}
      <ConfirmSubmit
        confirm={confirm}
        confirmLabel={confirmLabel}
        variant={variant}
        confirmVariant={confirmVariant}
        size={size}
        disabled={disabled}
      >
        {children}
      </ConfirmSubmit>
      {inlineMessage && state?.message && !state.ok && <span role="alert" className="text-xs text-danger">{state.message}</span>}
    </form>
  );
}
