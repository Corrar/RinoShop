import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const control =
  "w-full min-w-0 rounded-[14px] border-[.5px] border-line bg-sunken px-3.5 text-[15px] text-fg " +
  "placeholder:text-fg-3 outline-none transition-colors focus:border-line-2 focus:bg-raised " +
  "aria-[invalid=true]:border-danger disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-24 py-3 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cn(control, "h-11 appearance-none bg-[length:14px] pr-9", className)} {...props}>
      {children}
    </select>
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-[13px] font-medium text-fg-2", className)} {...props} />;
}

/** Rótulo + controle + dica/erro */
export function Field({
  label,
  hint,
  error,
  htmlFor,
  className,
  children,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | string[] | null;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  const err = Array.isArray(error) ? error[0] : error;
  return (
    <div className={cn("grid gap-1.5", className)}>
      {label && <Label htmlFor={htmlFor}>{label}</Label>}
      {children}
      {err ? (
        <p className="text-xs text-danger">{err}</p>
      ) : hint ? (
        <p className="text-xs text-fg-3">{hint}</p>
      ) : null}
    </div>
  );
}

/** Checkbox estilizado como switch (funciona sem JS, envia "on") */
export function Switch({
  label,
  description,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-4", className)}>
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-xs text-fg-3">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" {...props} />
        <span className="h-6 w-10 rounded-full bg-sunken shadow-hi ring-[.5px] ring-line-2 transition-colors peer-checked:bg-mint" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-fg-2 transition-transform duration-300 ease-spring peer-checked:translate-x-4 peer-checked:bg-white" />
      </span>
    </label>
  );
}
