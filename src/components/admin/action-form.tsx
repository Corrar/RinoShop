"use client";

import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { safeAction } from "@/lib/safe-action";
import { toast } from "@/components/ui/toast";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { keepValuesOnError, type ActionState, type FormAction } from "./action-state";

/**
 * Formulário ligado a uma server action com feedback (FormMessage).
 * `children` pode ser função para receber o estado (erros por campo).
 */
export function ActionForm({
  action,
  children,
  className,
  messageClassName,
  onSuccess,
  hideMessage,
}: {
  action: FormAction;
  children: ReactNode | ((state: ActionState, pending: boolean) => ReactNode);
  className?: string;
  messageClassName?: string;
  onSuccess?: () => void;
  hideMessage?: boolean;
}) {
  const guard = useMemo(() => keepValuesOnError(safeAction(action)), [action]);
  const [state, formAction, pending] = useActionState(guard.action, null);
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
      {!hideMessage && state?.message && (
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
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-card shadow-float py-1 pl-3 pr-1 text-[12.5px] text-fg animate-fade-up">
      <span>{confirm}</span>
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
  inlineMessage?: boolean;
}) {
  const safe = useMemo(() => safeAction(action), [action]);
  const [state, formAction] = useActionState(safe, null);
  // sucesso também aparece (a linha costuma sumir da lista depois da ação, então avisa por toast)
  useEffect(() => {
    if (state?.ok && state.message) toast.success(state.message);
    else if (state && !state.ok && state.message && !inlineMessage) toast.error(state.message);
  }, [state, inlineMessage]);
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
      {inlineMessage && state?.message && !state.ok && <span className="text-xs text-danger">{state.message}</span>}
    </form>
  );
}
