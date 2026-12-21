import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Peças do visual "cartão branco grande" do painel do lojista
 * (início, produtos, cupons, pedidos): superfície, controle segmentado,
 * célula de número e cabeçalho de seção.
 */

export const SURFACE = "rounded-[28px] bg-card shadow-float";

/** Cabeçalho grande de página: sobretítulo cinza, título e descrição */
export function BigHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-2xl">
        <p className="text-[13.5px] font-medium text-fg-3">{eyebrow}</p>
        <h1 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">{title}</h1>
        {description && <p className="mt-2 text-[15px] leading-snug text-fg-2">{description}</p>}
      </div>
      {children}
    </header>
  );
}

/** Controle segmentado em pílula: o item ativo fica escuro */
export function Segmented({
  items,
  label,
  fill,
  className,
}: {
  items: { label: string; href: string; active?: boolean; count?: number; alert?: boolean }[];
  label: string;
  fill?: boolean;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-card p-1 shadow-float",
        fill ? "w-full" : "w-fit",
        className,
      )}
    >
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          scroll={false}
          aria-current={it.active ? "page" : undefined}
          className={cn(
            "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13.5px] font-semibold transition-colors",
            fill && "flex-1 px-2",
            it.active ? "bg-ink text-on-ink" : "text-fg-2 hover:text-ink",
          )}
        >
          {it.label}
          {it.count != null && it.count > 0 && (
            <span
              className={cn(
                "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums",
                it.alert ? "bg-coral text-white" : it.active ? "bg-white/20" : "bg-sunken text-fg-2",
              )}
            >
              {it.count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Um indicador dentro da grade de números (grid gap-px sobre bg-line) */
export function StatCell({
  label,
  value,
  caption,
  delta,
}: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  delta?: { up: boolean; text: string } | null;
}) {
  return (
    <div className="@container min-w-0 bg-card p-4 sm:p-5">
      <p className="truncate text-[13px] font-medium text-fg-2">{label}</p>
      {/* o número encolhe com o cartão (cqi) em vez de cortar "R$ 1.234,…" no celular pequeno */}
      <p className="mt-2 truncate text-[min(28px,13.5cqi)] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums sm:text-[min(32px,13.5cqi)]">{value}</p>
      <p className="mt-2 flex min-w-0 items-center gap-1 text-[12px] text-fg-3">
        {delta ? (
          <>
            <span className={cn("inline-flex shrink-0 items-center gap-0.5 font-semibold", delta.up ? "text-[#2e7d4f]" : "text-coral")}>
              {delta.up ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
              {delta.text}
            </span>
            <span className="truncate">{caption ?? "vs. anterior"}</span>
          </>
        ) : (
          <span className="truncate">{caption ?? " "}</span>
        )}
      </p>
    </div>
  );
}

/** Título de seção dentro de um cartão, com link opcional em pílula contornada */
export function SectionHead({
  title,
  caption,
  more,
}: {
  title: ReactNode;
  caption?: ReactNode;
  more?: { href: string; label: string; external?: boolean };
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h3 className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">{title}</h3>
        {caption && <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{caption}</p>}
      </div>
      {more && (
        <Link
          href={more.href}
          target={more.external ? "_blank" : undefined}
          className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border-[1.5px] border-ink pl-3 pr-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
        >
          {more.label}
          <ChevronRight className="size-3.5" />
        </Link>
      )}
    </div>
  );
}
