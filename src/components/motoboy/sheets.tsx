"use client";

import { useId, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { cn } from "@/lib/utils";
import { inkButton } from "./ui";

/** Janela com título, conteúdo que rola e um botão no pé. O Voltar do celular fecha */
export function ActSheet({
  open, onClose, title, eyebrow, busy, size = "sm", children, foot,
}: {
  open: boolean; onClose: () => void; title: ReactNode; eyebrow?: ReactNode; busy: boolean; size?: "sm" | "md" | "lg"; children?: ReactNode; foot: ReactNode;
}) {
  const id = useId();
  return (
    <Sheet open={open} onClose={onClose} labelledBy={id} size={size} busy={busy} className="vd-janela">
      <SheetHeader title={title} eyebrow={eyebrow} titleId={id} onClose={onClose} busy={busy} />
      {/* o texto do contrato não tem nada para focar: sem isto, o teclado não rola a janela */}
      <div tabIndex={0} role="region" aria-labelledby={id} className="grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-4 py-4 focus-visible:-outline-offset-2 sm:px-5">{children}</div>
      <div className="grid shrink-0 gap-2.5 border-t border-line px-4 pb-[calc(14px+env(safe-area-inset-bottom))] pt-3 sm:px-5">{foot}</div>
    </Sheet>
  );
}

/** Botão do pé: gira enquanto espera */
export function MainButton({ busy, onClick, disabled, type = "button", children, className }: { busy: boolean; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; children: ReactNode; className?: string }) {
  return (
    <button type={type} onClick={onClick} disabled={busy || disabled} className={cn(inkButton, "min-h-12! w-full text-[15px]!", className)}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Uma escolha entre várias, uma por linha, como em "Informar um problema" da loja */
export function Choices<K extends string>({ name, label, value, options, onChange, hideLabel }: { name: string; label: string; hideLabel?: boolean; value: K | null; options: readonly { key: K; label: string; hint?: string }[]; onChange: (k: K) => void }) {
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className={cn("mb-1.5 text-[13.5px] font-semibold text-ink", hideLabel && "sr-only")}>{label}</legend>
      {options.map((o) => (
        <label
          key={o.key}
          className={cn(
            "flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] border-[1.5px] px-3 py-2 transition-colors has-focus-visible:ring-4 has-focus-visible:ring-ink/10",
            value === o.key ? "border-ink bg-card" : "border-transparent bg-sunken hover:bg-raised",
          )}
        >
          <input type="radio" name={name} value={o.key} checked={value === o.key} onChange={() => onChange(o.key)} className="peer sr-only" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold leading-snug text-ink">{o.label}</span>
            {o.hint && <span className="block text-[12.5px] leading-snug text-fg-2">{o.hint}</span>}
          </span>
          <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]", value === o.key ? "border-ink bg-ink" : "border-line-2 bg-card")}>
            <span className={cn("size-2 rounded-full bg-on-ink", value !== o.key && "hidden")} />
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Sim, Não ou Não sei, lado a lado */
export function Pick<K extends string>({ name, label, hint, value, options, onChange }: { name: string; label: string; hint?: ReactNode; value: K | null; options: readonly { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-[13.5px] font-semibold leading-snug text-ink">{label}</legend>
      <div className="flex gap-1.5">
        {options.map((o) => (
          <label
            key={o.key}
            className={cn(
              "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-[1.5px] px-2 text-center text-[13.5px] font-semibold leading-tight text-ink transition-colors has-focus-visible:ring-4 has-focus-visible:ring-ink/10",
              value === o.key ? "vd-tinta border-ink bg-ink text-on-ink!" : "border-transparent bg-sunken hover:bg-raised",
            )}
          >
            <input type="radio" name={name} value={o.key} checked={value === o.key} onChange={() => onChange(o.key)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="text-[12.5px] leading-snug text-fg-2">{hint}</p>}
    </fieldset>
  );
}

/** Caixa de marcar com o texto ao lado: nunca vem marcada */
export function Tick({ name, checked, onChange, error, children }: { name: string; checked: boolean; onChange: (on: boolean) => void; error?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-erro` : undefined}
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <span className="text-[14px] leading-snug text-fg">{children}</span>
      </label>
      {error && (
        <p id={`${id}-erro`} className="pl-8 text-[12.5px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
