"use client";

import { useId, type ComponentProps, type KeyboardEvent } from "react";
import { Loader2, MoonStar } from "lucide-react";
import { ageRuleText } from "@/lib/course";
import { ENROLL_NOTE_MAX, STUDENT_NAME_MAX } from "@/lib/enrollment";
import { cn } from "@/lib/utils";
import type { EnrollFormErrors, EnrollFormField, EnrollValues } from "./enroll-form";

/* Campos da matrícula. A folha da aula experimental pede os mesmos dados e reaproveita EnrollPersonFields. */

// 16px: com menos, o iPhone dá zoom ao tocar no campo
const control =
  "block w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 text-[16px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger";

/** Enter numa linha enviaria antes de a pessoa terminar: vai ao próximo campo ou fecha o teclado */
function enterKey(e: KeyboardEvent<HTMLInputElement>, next?: EnrollFormField) {
  // 229: no Safari, o Enter que confirma a palavra em composição
  if (e.key !== "Enter" || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
  e.preventDefault();
  if (next) e.currentTarget.form?.querySelector<HTMLElement>(`[data-field="${next}"] input`)?.focus();
  else e.currentTarget.blur();
}

function Line({ field, next, label, error, onChange, ...props }: { field: EnrollFormField; next?: EnrollFormField; label: string; error?: string; onChange: (v: string) => void } & Omit<ComponentProps<"input">, "onChange">) {
  const id = useId();
  return (
    <div data-field={field}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-fg sm:text-[14px]">
        {label}
      </label>
      <input
        id={id}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => enterKey(e, next)}
        enterKeyHint={next ? "next" : "done"}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-erro` : undefined}
        className={cn(control, "h-11 sm:h-12")}
        {...props}
      />
      {error && (
        <p id={`${id}-erro`} className="mt-1.5 text-[12.5px] text-danger sm:text-[13px]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Aluno, responsável, WhatsApp e recado */
export function EnrollPersonFields({
  values,
  errors,
  onChange,
  onMinor,
  noNote = false,
}: {
  values: EnrollValues;
  errors: EnrollFormErrors;
  /** o recado já foi pedido num passo anterior */
  noNote?: boolean;
  onChange: (field: EnrollFormField, value: string) => void;
  onMinor: (minor: boolean) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
        <Line
          field="studentName"
          next={values.minor ? "guardianName" : "phone"}
          label="Nome do aluno"
          value={values.studentName}
          onChange={(v) => onChange("studentName", v)}
          error={errors.studentName}
          maxLength={STUDENT_NAME_MAX}
          autoComplete={values.minor ? "off" : "name"}
          placeholder="Quem vai estudar"
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px] text-ink sm:text-[14.5px]">
          <input type="checkbox" checked={values.minor} onChange={(e) => onMinor(e.target.checked)} aria-describedby={values.minor ? `${id}-idade` : undefined} className="size-5 shrink-0 accent-[var(--color-coral)]" />
          O aluno tem menos de 18 anos
        </label>
        {values.minor && (
          <p id={`${id}-idade`} className="mb-2 text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">
            {ageRuleText}
          </p>
        )}
        {values.minor && (
          <Line
            field="guardianName"
            next="phone"
            label="Nome do responsável"
            value={values.guardianName}
            onChange={(v) => onChange("guardianName", v)}
            error={errors.guardianName}
            maxLength={STUDENT_NAME_MAX}
            autoComplete="name"
            placeholder="Pai, mãe ou responsável"
          />
        )}
      </div>

      <Line
        field="phone"
        label={values.minor ? "WhatsApp do responsável" : "Seu WhatsApp"}
        value={values.phone}
        onChange={(v) => onChange("phone", v.replace(/[^\d()\s+-]/g, "").slice(0, 20))}
        error={errors.phone}
        maxLength={20}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="(18) 99876-5432"
      />

      {!noNote && (
        <div data-field="note">
          <label htmlFor={`${id}-recado`} className="mb-1.5 block text-[13px] font-medium text-fg sm:text-[14px]">
            Recado para a escola <span className="font-normal text-fg-2">(opcional)</span>
          </label>
          <textarea
            id={`${id}-recado`}
            value={values.note}
            onChange={(e) => onChange("note", e.target.value)}
            rows={2}
            maxLength={ENROLL_NOTE_MAX}
            placeholder="Ex.: já fiz o básico em outra escola"
            aria-invalid={Boolean(errors.note)}
            className={cn(control, "resize-none py-3 leading-snug")}
          />
          {errors.note && <p className="mt-1.5 text-[12.5px] text-danger sm:text-[13px]">{errors.note}</p>}
        </div>
      )}
    </>
  );
}

export type EnrollSummary = { course: string; /** turma e horário, ou as aulas do pacote */ detail: string; price: string; /** "Matrícula R$ 50 · Material R$ 180" */ fees: string };

/** O que está sendo pedido, no alto da folha */
export function EnrollSummaryCard({ summary: s }: { summary: EnrollSummary }) {
  return (
    <div className="rounded-[16px] bg-bone px-4 py-3">
      <p className="break-words text-[14.5px] font-semibold leading-snug text-ink">{s.course}</p>
      {s.detail && <p className="mt-0.5 break-words text-[13px] leading-snug text-fg-2">{s.detail}</p>}
      <p className="mt-1.5 text-[13px] leading-snug tabular-nums text-fg">
        <b className="font-semibold text-ink">{s.price}</b>
        {s.fees && <span className="text-fg-2"> · {s.fees}</span>}
      </p>
    </div>
  );
}

/** Formulário da matrícula e o botão de enviar */
export function EnrollFieldsForm({
  values,
  errors,
  failure,
  summary,
  waitlist,
  closedText,
  sending,
  onChange,
  onMinor,
  onSubmit,
}: {
  values: EnrollValues;
  errors: EnrollFormErrors;
  /** por que o último envio não deu certo (fora dos campos) */
  failure: string | null;
  summary: EnrollSummary;
  /** turma cheia: o pedido vai para a lista de espera */
  waitlist: boolean;
  /** enrollClosedText */
  closedText: string | null;
  sending: boolean;
  onChange: (field: EnrollFormField, value: string) => void;
  onMinor: (minor: boolean) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:p-5">
        <fieldset disabled={sending} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          <EnrollSummaryCard summary={summary} />
          {waitlist && <p className="rounded-[14px] bg-amber-soft px-4 py-3 text-[13px] leading-snug text-fg">Esta turma está cheia. Se abrir uma vaga, a escola chama quem está na lista de espera.</p>}
          {closedText && (
            <p className="flex items-start gap-2.5 rounded-[14px] bg-sunken p-3 text-[13px] leading-snug text-fg">
              <MoonStar className="mt-px size-4 shrink-0 text-fg-2" aria-hidden />
              <span>{closedText}</span>
            </p>
          )}
          <EnrollPersonFields values={values} errors={errors} onChange={onChange} onMinor={onMinor} />
          <p className="text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">A escola recebe estes dados e responde por aqui. A mensalidade é paga direto para a escola.</p>
        </fieldset>
      </div>

      <div className="shrink-0 border-t border-line px-4 py-2.5 sm:px-5 sm:py-3.5">
        {failure && (
          <p role="alert" className="mb-3 text-[13px] leading-snug text-danger sm:text-[14px]">
            {failure}
          </p>
        )}
        <button
          type="submit"
          disabled={sending}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-[15px] font-semibold text-on-ink transition-[transform,opacity] active:scale-[.98] disabled:opacity-60"
        >
          {sending && <Loader2 className="size-[18px] animate-spin" aria-hidden />}
          <span aria-live="polite">{sending ? "Enviando…" : waitlist ? "Entrar na lista de espera" : "Enviar pedido de matrícula"}</span>
        </button>
      </div>
    </form>
  );
}
