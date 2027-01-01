import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { GlassTabs } from "@/components/ui/glass";
import { cn } from "@/lib/utils";

/**
 * Peças do visual "cartão branco grande" do painel do lojista
 * (início, produtos, cupons, pedidos): superfície, controle segmentado,
 * célula de número e cabeçalho de seção.
 */

export const SURFACE = "rounded-[28px] bg-card shadow-float";

/** Cabeçalho de página: no celular só o título; a partir do tablet, sobretítulo e descrição */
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
    <header className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-2xl">
        {/* celular: só o título. O sobretítulo repete o menu e a frase empurra o que a pessoa veio fazer */}
        <p className="hidden text-[13.5px] font-medium text-fg-3 sm:block">{eyebrow}</p>
        <h1 className="text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:mt-1 sm:text-[38px] sm:leading-[1.05]">{title}</h1>
        {description && <p className="mt-2 hidden text-[15px] leading-snug text-fg-2 sm:block">{description}</p>}
      </div>
      {children}
    </header>
  );
}

/** Abas de vidro que trocam de endereço: a pílula desliza até a escolhida (ver ui/glass.tsx) */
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
    <GlassTabs
      label={label}
      fill={fill}
      className={className}
      value={items.find((it) => it.active)?.href ?? null}
      items={items.map((it) => ({ key: it.href, label: it.label, href: it.href, count: it.count ?? 0, alert: it.alert }))}
    />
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
            <span className={cn("inline-flex shrink-0 items-center gap-0.5 font-semibold", delta.up ? "text-mint-deep" : "text-coral")}>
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
          className="hit relative inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border-[1.5px] border-ink pl-3 pr-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
        >
          {more.label}
          <ChevronRight className="size-3.5" />
        </Link>
      )}
    </div>
  );
}
