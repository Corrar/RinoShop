"use client";

import { useId, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { Loader2, MoonStar } from "lucide-react";
import { cn } from "@/lib/utils";
import { QUOTE_TEXT_MAX, QUOTE_WISH_MAX } from "@/lib/quote";
import { WISH_SHORTCUTS, type QuoteErrors, type QuoteField, type QuoteFields } from "./quote-form";

// 16px: com menos, o iPhone dá zoom ao tocar no campo
const control =
  "block w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 text-[16px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger";

/** Enter num campo de uma linha enviaria o pedido, talvez antes das fotos: vai ao próximo campo ou fecha o teclado */
export function enterKey(e: KeyboardEvent<HTMLInputElement>, next?: QuoteField) {
  // 229: no Safari, o Enter que confirma a palavra em composição
  if (e.key !== "Enter" || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
  e.preventDefault();
  if (next) e.currentTarget.form?.querySelector<HTMLElement>(`[data-field="${next}"] input`)?.focus();
  else e.currentTarget.blur();
}

function Line({
  field,
  next,
  label,
  optional,
  value,
  error,
  onChange,
  ...props
}: { field: QuoteField; /** para onde o Enter leva (vazio = fecha o teclado) */ next?: QuoteField; label: string; optional?: boolean; error?: string; onChange: (v: string) => void } & Omit<ComponentProps<"input">, "onChange">) {
  const id = useId();
  return (
    <div data-field={field}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] sm:text-[14px] font-medium text-fg">
        {label} {optional && <span className="font-normal text-fg-2">(opcional)</span>}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => enterKey(e, next)}
        enterKeyHint={next ? "next" : "done"}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-erro` : undefined}
        className={cn(control, "h-11 sm:h-12")}
        {...props}
      />
      {error && (
        <p id={`${id}-erro`} className="mt-1.5 text-[12.5px] sm:text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Campos do pedido de orçamento e o botão de enviar */
export function QuoteFieldsForm({
  values,
  errors,
  failure,
  placeholder,
  hint,
  wishPlaceholder,
  closedText,
  sending,
  preparing,
  photos,
  onChange,
  onSubmit,
}: {
  values: QuoteFields;
  errors: QuoteErrors;
  /** por que o último envio não deu certo (fora dos campos) */
  failure: string | null;
  placeholder: string;
  /** quoteHint */
  hint: string | null;
  wishPlaceholder: string;
  /** quoteClosedText */
  closedText: string | null;
  sending: boolean;
  /** foto ainda sendo reduzida */
  preparing: boolean;
  photos: ReactNode;
  onChange: (field: QuoteField, value: string) => void;
  onSubmit: () => void;
}) {
  const id = useId();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      {/* relative: sem ele o campo de arquivo escondido escapa da rolagem e a folha inteira passa a rolar, levando o título */}
      <div className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:p-5">
        <fieldset disabled={sending} className="grid min-w-0 gap-4 sm:gap-5">
          {closedText && (
            <p className="flex items-start gap-2.5 rounded-[14px] bg-sunken p-3 sm:p-3.5 text-[13px] sm:text-[14px] leading-snug text-fg">
              <MoonStar className="mt-px size-4 sm:size-[18px] shrink-0 text-fg-2" aria-hidden />
              <span>{closedText}</span>
            </p>
          )}

          <div data-field="text">
            <label htmlFor={id} className="mb-1.5 block text-[15px] sm:text-[16px] font-semibold text-ink">
              O que você precisa?
            </label>
            <textarea
              id={id}
              value={values.text}
              onChange={(e) => onChange("text", e.target.value)}
              rows={4}
              maxLength={QUOTE_TEXT_MAX}
              placeholder={placeholder}
              aria-invalid={Boolean(errors.text)}
              aria-describedby={errors.text || hint ? `${id}-erro` : undefined}
              className={cn(control, "resize-none py-3 leading-snug")}
            />
            <div className="mt-1.5 flex items-start justify-between gap-3 text-[12.5px] sm:text-[13px]">
              <p id={`${id}-erro`} className={errors.text ? "text-danger" : "text-fg-2"}>
                {errors.text || hint}
              </p>
              <span className="shrink-0 tabular-nums text-fg-3" aria-hidden>
                {values.text.length}/{QUOTE_TEXT_MAX}
              </span>
            </div>
          </div>

          <div className="grid gap-2">
            <Line field="wishDate" label="Para quando?" optional value={values.wishDate} onChange={(v) => onChange("wishDate", v)} error={errors.wishDate} maxLength={QUOTE_WISH_MAX} placeholder={wishPlaceholder} autoComplete="off" />
            <div className="flex flex-wrap gap-2">
              {WISH_SHORTCUTS.map((w) => {
                const on = values.wishDate === w;
                return (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChange("wishDate", on ? "" : w)}
                    className={cn("hit relative h-9 sm:h-11 rounded-full px-4 text-[13px] sm:text-[14px] font-medium transition-colors", on ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-raised")}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </div>

          {photos}

          <Line field="name" next="phone" label="Seu nome" value={values.name} onChange={(v) => onChange("name", v)} error={errors.name} maxLength={80} autoComplete="name" placeholder="Como devemos te chamar?" />
          <div>
            <Line
              field="phone"
              label="Seu WhatsApp"
              value={values.phone}
              onChange={(v) => onChange("phone", v.replace(/[^\d()\s+-]/g, "").slice(0, 20))}
              error={errors.phone}
              maxLength={20}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(18) 99876-5432"
            />
            <p className="mt-1.5 text-[12.5px] sm:text-[13px] text-fg-2">A loja recebe seu nome e seu WhatsApp junto com o pedido.</p>
          </div>
        </fieldset>
      </div>

      <div className="shrink-0 border-t border-line px-4 py-2.5 sm:px-5 sm:py-3.5">
        {failure && (
          <p role="alert" className="mb-3 text-[13px] sm:text-[14px] leading-snug text-danger">
            {failure}
          </p>
        )}
        <button
          type="submit"
          disabled={sending || preparing}
          className="inline-flex h-12 sm:h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-[15px] sm:text-[16px] font-semibold text-on-ink transition-[transform,opacity] active:scale-[.98] disabled:opacity-60"
        >
          {(sending || preparing) && <Loader2 className="size-[18px] sm:size-5 animate-spin" aria-hidden />}
          <span aria-live="polite">{sending ? "Enviando…" : preparing ? "Abrindo a foto…" : "Enviar pedido"}</span>
        </button>
      </div>
    </form>
  );
}
