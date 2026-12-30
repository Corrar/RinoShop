"use client";

import type { ReactNode } from "react";
import { Boxes, CalendarRange, FileText, GraduationCap, Minus, Plus, Scale, Tag, TrendingUp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MoneyInput } from "../fields";
import type { Way } from "./course";

/* Peças do cadastro "Como você cobra?" */

export const MODE_ICON: Record<Way, ReactNode> = { qty: <Boxes />, measure: <Scale />, fixed: <Tag />, from: <TrendingUp />, quote: <FileText />, monthly: <CalendarRange />, course: <GraduationCap /> };

export const Block = ({ children, className, label, id }: { children: ReactNode; className?: string; label?: string; id?: string }) => (
  <section id={id} aria-label={label} className={cn("grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float", className)}>
    {children}
  </section>
);

export const Title = ({ children, extra, hint, id, htmlFor }: { children: ReactNode; extra?: string; hint?: ReactNode; id?: string; htmlFor?: string }) => {
  const text = (
    <>
      {children}
      {extra && <span className="font-normal text-fg-3"> {extra}</span>}
    </>
  );
  return (
    <div>
      {htmlFor ? (
        <label id={id} htmlFor={htmlFor} className="block text-[14px] font-semibold text-ink">
          {text}
        </label>
      ) : (
        <p id={id} className="text-[14px] font-semibold text-ink">
          {text}
        </p>
      )}
      {hint && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{hint}</p>}
    </div>
  );
};

/** Erro junto do campo */
export const Wrong = ({ id, children }: { id?: string; children?: string | null }) =>
  children ? (
    <p id={id} role="alert" className="text-[12.5px] leading-snug text-danger">
      {children}
    </p>
  ) : null;

/** Escolha de um em pílulas */
export function Pills<T extends string | number>({ options, value, onPick, label, className }: { options: readonly { value: T; text: string }[]; value: T; onPick: (v: T) => void; label: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onPick(o.value)}
          className={cn(
            "hit-y relative h-9 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold transition-colors",
            o.value === value ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
          )}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

/** Duas respostas lado a lado */
export function TwoWay({ options, value, onPick, label, tall }: { options: readonly { value: boolean; text: string; icon?: ReactNode }[]; value: boolean; onPick: (v: boolean) => void; label: string; tall?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <button
          key={o.text}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onPick(o.value)}
          className={cn(
            "flex items-center justify-center gap-2 rounded-[16px] border-[1.5px] text-[14px] font-semibold transition-colors [&_svg]:size-[18px]",
            tall ? "h-12" : "h-11",
            o.value === value ? "border-ink text-ink" : "border-line-2 text-fg-2 hover:border-fg-3",
          )}
        >
          {o.icon}
          {o.text}
        </button>
      ))}
    </div>
  );
}

/** Pergunta de sim ou não, com a chave à direita */
export const SwitchRow = ({ id, title, hint, on, onChange }: { id?: string; title: string; hint: ReactNode; on: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex cursor-pointer items-center gap-3">
    <span className="min-w-0 flex-1">
      <span className="block text-[14px] font-semibold text-ink">{title}</span>
      <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{hint}</span>
    </span>
    <input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
    <span aria-hidden className={cn("flex h-7 w-12 shrink-0 items-center rounded-full px-1 transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-ink/10", on ? "bg-ink" : "bg-raised")}>
      <i className={cn("size-5 rounded-full bg-card shadow-key transition-transform", on && "translate-x-5")} />
    </span>
  </label>
);

/** Número pequeno, com menos e mais */
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const btn = "grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken disabled:opacity-25 [&_svg]:size-[18px]";
  return (
    <div role="group" aria-label={label} className="flex items-center rounded-full border-[1.5px] border-line-2">
      <button type="button" aria-label={`${label}: menos`} disabled={value <= min} onClick={() => onChange(value - 1)} className={btn}>
        <Minus />
      </button>
      <output aria-live="polite" className="w-7 text-center text-[16px] font-semibold tabular-nums text-ink">
        {value}
      </output>
      <button type="button" aria-label={`${label}: mais`} disabled={value >= max} onClick={() => onChange(value + 1)} className={btn}>
        <Plus />
      </button>
    </div>
  );
}

/** Preço digitado, com o R$ mais perto do número para caber em linha */
export function Price({ name, value, onChange, label, wrong, className, id }: { name: string; value: string; onChange: (v: string) => void; label?: string; wrong?: boolean; className?: string; id?: string }) {
  return (
    <MoneyInput
      id={id}
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      aria-invalid={wrong ? true : undefined}
      maxLength={12}
      className={cn("shrink-0 [&>span]:left-2.5! [&_input]:pl-[31px]! [&_input]:pr-1.5! [&_input]:font-semibold [&_input]:tabular-nums", className)}
    />
  );
}

export const RemoveButton = ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="hit relative grid size-6 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:text-ink disabled:opacity-30">
    <X className="size-[18px]" />
  </button>
);

export const AddLink = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="hit-y relative inline-flex items-center gap-1.5 justify-self-start text-[13.5px] font-semibold text-ink underline-offset-4 hover:underline">
    <Plus className="size-4" /> {children}
  </button>
);

/** Preço ao lado do nome: cabe "12.500,00" */
export const PRICE_W = "w-[124px]";

/** Nome, preço e o X na mesma linha; em tela bem estreita o preço desce, para o nome aparecer inteiro */
export const priceRow = "flex items-center gap-1.5 max-[400px]:flex-wrap";
export const priceRowName = "min-w-0 flex-1 max-[400px]:basis-[calc(100%-32px)]";
export const priceRowPrice = "max-[400px]:order-last max-[400px]:ml-auto";

/** Texto que se edita no próprio lugar: parece um título até ser tocado */
export const nameField = "h-11 min-w-0 flex-1 px-2! text-[14.5px] font-semibold";
