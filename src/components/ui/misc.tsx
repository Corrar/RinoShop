import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";

export function PageHeader({
  eyebrow,
  emoji,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  /** ilustração 3D ao lado do título (num círculo suave, como nas páginas do app) */
  emoji?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0 max-w-2xl">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="flex items-center gap-3 text-[24px] font-bold tracking-[-0.02em] text-ink sm:text-[28px]">
          {emoji && (
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-card shadow-[0_1px_0_rgb(0_0_0/.04)] ring-1 ring-line sm:size-12">
              <Emoji char={emoji} className="text-[24px] sm:text-[26px]" />
            </span>
          )}
          <span className="min-w-0">{title}</span>
        </h1>
        {description && <p className="mt-2 text-[14px] leading-relaxed text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid justify-items-center gap-2 rounded-2xl border border-dashed border-line-2 px-6 py-12 text-center",
        className,
      )}
    >
      {icon && <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-sunken text-fg-2 [&_svg]:size-5">{icon}</div>}
      <p className="text-lg font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-sm text-fg-3">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Mensagem de retorno de formulário (server actions) */
export function FormMessage({ state }: { state?: { ok?: boolean; message?: string } | null }) {
  if (!state?.message) return null;
  return (
    <p
      // erro é anunciado na hora pelo leitor de tela; sucesso, quando ele terminar de falar
      role={state.ok ? "status" : "alert"}
      tabIndex={-1}
      className={cn(
        "rounded-xl px-3.5 py-2.5 text-[13px] font-medium",
        state.ok ? "bg-mint-soft text-mint-deep" : "bg-danger/10 text-danger-deep",
      )}
    >
      {state.message}
    </p>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn("border-0 border-t-[.5px] border-line", className)} />;
}

/** Tabela responsiva simples */
export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[560px] border-collapse text-left text-[13.5px] [&_td]:border-t-[.5px] [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:pb-2.5 [&_th]:pt-1 [&_th]:text-[12px] [&_th]:font-semibold [&_th]:text-fg-2 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-hover">
        {children}
      </table>
    </div>
  );
}
