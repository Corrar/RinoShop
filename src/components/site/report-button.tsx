"use client";

import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Flag, X } from "lucide-react";
import { reportContent, type ReportState } from "@/app/(site)/report-actions";
import { REPORT_DETAILS_MAX, REPORT_REASONS, type ReportTarget } from "@/lib/report-reasons";
import { safeAction } from "@/lib/safe-action";
import { keepValuesOnError } from "@/components/admin/action-state";
import { Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { cn } from "@/lib/utils";

const safeReport = safeAction(reportContent);

const TITLES: Record<ReportTarget, string> = { REVIEW: "Denunciar avaliação", STORE: "Denunciar loja", PRODUCT: "Denunciar item" };
const WHAT: Record<ReportTarget, string> = { REVIEW: "esta avaliação", STORE: "esta loja", PRODUCT: "este item" };

/**
 * "Denunciar" de uma avaliação, item ou loja: abre uma janela com o motivo e um texto opcional.
 * Funciona com ou sem conta. Cada abertura começa um formulário novo.
 */
export function ReportButton({
  target,
  id,
  label = "Denunciar",
  className,
}: {
  target: ReportTarget;
  id: string;
  label?: string;
  className?: string;
}) {
  const [opened, setOpened] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpened((n) => n + 1);
          setOpen(true);
        }}
        className={cn(
          "inline-flex min-h-8 items-center gap-1 rounded-full text-[12.5px] font-medium text-fg-3 underline-offset-2 transition-colors hover:text-ink hover:underline",
          className,
        )}
      >
        <Flag className="size-3.5" aria-hidden />
        {label}
      </button>
      {open && <ReportDialog key={opened} target={target} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportDialog({ target, id, onClose }: { target: ReportTarget; id: string; onClose: () => void }) {
  const guard = useMemo(() => keepValuesOnError(safeReport), []);
  const [state, action, pending] = useActionState<ReportState, FormData>(guard.action, null);
  const [reason, setReason] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModal(dialogRef, onClose, pending);
  useBackToClose(true, onClose, { busy: pending });
  // envio recusado: o texto e o motivo ficam (o React chama form.reset() depois da action)
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    form.addEventListener("reset", guard.onReset);
    return () => form.removeEventListener("reset", guard.onReset);
  }, [guard]);
  const done = state?.ok === true;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={() => !pending && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[20px] bg-bg text-left shadow-2xl outline-none sm:rounded-[28px]"
      >
        <header className="flex items-start gap-3 px-4 pb-1.5 pt-4 sm:px-6 sm:pb-2 sm:pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[16px] font-semibold sm:text-[20px] leading-tight tracking-[-0.02em] text-ink">
              {TITLES[target]}
            </h2>
            {!done && <p className="mt-0.5 text-[12.5px] leading-snug sm:mt-1 sm:text-[13.5px] text-fg-2">Por que {WHAT[target]} não deveria estar no Vitraa?</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            aria-label="Fechar"
            className="hit relative grid size-9 shrink-0 sm:size-10 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink"
          >
            <X className="size-[18px] sm:size-5" />
          </button>
        </header>

        {done ? (
          <div className="grid justify-items-center gap-3 px-6 pb-7 pt-4 text-center">
            <CheckCircle2 className="size-10 text-mint" aria-hidden />
            <p role="status" className="max-w-sm text-[14px] sm:text-[15px] leading-snug text-ink">
              {state.message}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-1 inline-flex h-11 items-center rounded-full bg-ink px-6 text-[14.5px] font-semibold text-on-ink hover:opacity-90"
            >
              Fechar
            </button>
          </div>
        ) : (
          <form ref={formRef} action={action} className="min-h-0 overflow-y-auto px-4 pb-4 sm:px-6 sm:pb-5">
            <input type="hidden" name="target" value={target} />
            <input type="hidden" name="id" value={id} />
            <fieldset className="mt-1.5 grid gap-1 sm:mt-2 sm:gap-1.5">
              <legend className="sr-only">Motivo</legend>
              {REPORT_REASONS.map((r) => (
                <label
                  key={r.code}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2 text-[13.5px] text-ink sm:text-[14.5px] transition-colors",
                    reason === r.code ? "bg-sunken font-semibold" : "hover:bg-hover",
                  )}
                >
                  <input
                    type="radio"
                    name="reason"
                    value={r.code}
                    required
                    checked={reason === r.code}
                    onChange={() => setReason(r.code)}
                    className="size-4 accent-[var(--color-ink)]"
                  />
                  {r.label}
                </label>
              ))}
            </fieldset>
            <label className="mt-3 block text-[12.5px] sm:mt-4 sm:text-[13.5px] font-medium text-fg-2" htmlFor={`${titleId}-details`}>
              {reason === "OTHER" ? "Conte o que aconteceu" : "Quer contar mais? (opcional)"}
            </label>
            <Textarea
              id={`${titleId}-details`}
              name="details"
              maxLength={REPORT_DETAILS_MAX}
              required={reason === "OTHER"}
              className="mt-1.5 min-h-20"
              aria-invalid={Boolean(state?.errors?.details)}
            />
            <p className="mt-2 text-[12px] leading-snug sm:text-[12.5px] text-fg-3">
              Quem foi denunciado não fica sabendo quem denunciou. Denúncia falsa de propósito também quebra as regras.
            </p>
            {state && !state.ok && (
              <div className="mt-3">
                <FormMessage state={state} />
              </div>
            )}
            <SubmitButton variant="ink" size="lg" className="mt-3 w-full sm:mt-4" pendingText="Enviando…">
              Enviar denúncia
            </SubmitButton>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
