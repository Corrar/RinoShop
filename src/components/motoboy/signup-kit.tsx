"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { ChevronDown, CircleAlert, MessageCircleQuestion } from "lucide-react";
import { cn } from "@/lib/utils";

/* Campos do cadastro, no desenho das telas de conta e do cadastro da loja: rótulo forte, caixa cinza sem borda.
   16px no campo: abaixo disso o iPhone aproxima a tela ao tocar */

const box =
  "h-12 w-full min-w-0 rounded-[14px] border-[1.5px] border-transparent bg-sunken px-3.5 text-[16px] text-ink outline-none placeholder:text-fg-3 transition-[background-color,border-color,box-shadow] " +
  "focus:border-ink focus:bg-card focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger";

export function SInput({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(box, className)} {...props} />;
}

export function SSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cn(box, "pr-9", className)} {...props}>
      {children}
    </select>
  );
}

export const FieldError = ({ id, children }: { id?: string; children: ReactNode }) => (
  <p id={id} role="alert" className="flex items-start gap-1.5 text-[13px] font-medium leading-snug text-danger-deep">
    <CircleAlert className="mt-px size-3.5 shrink-0" strokeWidth={2.4} aria-hidden />
    <span className="min-w-0">{children}</span>
  </p>
);

/** Rótulo, campo e uma linha embaixo: o erro ou a dica. O campo precisa do mesmo `id` */
export function SField({ id, label, hint, error, optional, children, className }: { id: string; label: string; hint?: ReactNode; error?: string; optional?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <label htmlFor={id} className="flex items-center gap-2 text-[14px] font-semibold text-ink">
        {label}
        {optional && <span className="rounded-full border border-line-2 px-2 text-[11px] font-medium text-fg-2">opcional</span>}
      </label>
      {children}
      {error ? <FieldError id={`${id}-msg`}>{error}</FieldError> : hint ? <p id={`${id}-msg`} className="text-[12.5px] leading-snug text-fg-2">{hint}</p> : null}
    </div>
  );
}
export const said = (id: string, error?: string, hint?: unknown) => ({ "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-msg` : undefined }) as const;

/** Pergunta da tela */
export function Question({ title, text, id }: { title: string; text?: ReactNode; id?: string }) {
  return (
    <div className="grid gap-1.5">
      <h1 id={id} tabIndex={-1} className="text-balance text-[30px] font-bold leading-[1.06] tracking-[-0.04em] text-ink outline-none sm:text-[34px]">
        {title}
      </h1>
      {text && <p className="text-[15px] leading-snug text-fg-2">{text}</p>}
    </div>
  );
}

/** Um assunto dentro da tela: cartão com ícone no cadastro; `flat`, só uma linha em cima, para quem já está num cartão */
export function Part({ title, text, icon, flat, aside, children }: { title: string; text?: ReactNode; icon?: ReactNode; flat?: boolean; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4", flat ? "border-t border-line pt-5" : "rounded-[22px] bg-card p-4 shadow-float sm:p-5")}>
      <div className="flex items-start gap-2.5">
        {!flat && icon && <PartIcon>{icon}</PartIcon>}
        <div className={cn("min-w-0 flex-1", !flat && icon && "pt-1")}>
          <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">{title}</h2>
          {text && <p className="mt-1 text-[13px] leading-snug text-fg-2">{text}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
const PartIcon = ({ children }: { children: ReactNode }) => (
  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-4" aria-hidden>
    {children}
  </span>
);

/** Assunto opcional: fechado até tocarem. `force`: tem erro dentro, então abre */
export function FoldPart({ title, text, icon, start, force, children }: { title: string; text: string; icon: ReactNode; start: boolean; force: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(start);
  const id = useId();
  if (force && !open) setOpen(true);
  return (
    <section className="min-w-0 rounded-[22px] bg-card shadow-float">
      <h2>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} className="flex w-full items-center gap-2.5 rounded-[22px] p-4 text-left sm:p-5">
          <PartIcon>{icon}</PartIcon>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">{title}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">{text}</span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-fg-3 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </h2>
      <div id={id} hidden={!open} className="px-4 pb-4 sm:px-5 sm:pb-5">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">{children}</div>
      </div>
    </section>
  );
}

export const Help = ({ href }: { href: string | null }) =>
  href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="hit relative inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken">
      <MessageCircleQuestion className="size-[18px]" strokeWidth={2.1} aria-hidden />
      Ajuda
    </a>
  ) : (
    <span className="w-11" aria-hidden />
  );

/** "10/05/1990" enquanto digita */
export function maskDate(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}
/** "10/05/1990" → "1990-05-10"; incompleta vai como está, e o servidor diz o que falta */
export const dateKey = (v: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(v) ? v.split("/").reverse().join("-") : "");
export const maskCpf = (v: string) =>
  v.replace(/\D/g, "").slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
export const maskCnpj = (v: string) =>
  v.replace(/\D/g, "").slice(0, 14).replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
