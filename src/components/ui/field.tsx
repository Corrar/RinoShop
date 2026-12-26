import { cloneElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const control =
  "w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 text-[15px] text-ink " +
  "placeholder:text-fg-3 outline-none transition-[border-color,box-shadow] focus:border-ink focus:ring-4 focus:ring-ink/[.06] " +
  "aria-[invalid=true]:border-danger disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-24 py-3 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    // a chave monta o campo de novo quando o valor salvo muda: um <select> já na tela ignora o
    // defaultValue novo, e depois de salvar voltava a mostrar o valor antigo
    <select key={props.defaultValue == null ? undefined : String(props.defaultValue)} className={cn(control, "h-11 pr-10", className)} {...props}>
      {children}
    </select>
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-[13px] font-medium text-fg-2", className)} {...props} />;
}

const SIMPLE = new Set<unknown>(["input", "select", "textarea", Input, Select, Textarea]);
const isSimpleControl = (node: ReactNode): node is ReactElement<{ "aria-invalid"?: boolean }> => isValidElement(node) && SIMPLE.has(node.type);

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
  const note = err ? (
    <p className="text-xs text-danger">{err}</p>
  ) : hint ? (
    <p className="text-xs text-fg-3">{hint}</p>
  ) : null;
  // campo recusado: contorno vermelho, e o leitor de tela diz que está errado
  const control = err && isSimpleControl(children) ? cloneElement(children, { "aria-invalid": true }) : children;
  // sem htmlFor e com um campo simples dentro, o rótulo envolve o campo: o leitor de tela anuncia o
  // nome do campo. Com grupos (botões, cores, switches) não: o rótulo acionaria o primeiro botão.
  if (label && !htmlFor && isSimpleControl(children))
    return (
      <div className={cn("grid gap-1.5", className)}>
        <label className="grid gap-1.5">
          <span className="text-[13px] font-medium text-fg-2">{label}</span>
          {control}
        </label>
        {note}
      </div>
    );
  return (
    <div className={cn("grid gap-1.5", className)}>
      {label && <Label htmlFor={htmlFor}>{label}</Label>}
      {control}
      {note}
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
        <span className="text-sm font-medium text-ink">{label}</span>
        {description && <span className="text-xs text-fg-3">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" {...props} />
        <span className="h-6 w-10 rounded-full bg-raised transition-colors peer-checked:bg-coral" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring peer-checked:translate-x-4" />
      </span>
    </label>
  );
}
