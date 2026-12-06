import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { money, moneyCompact, percent } from "@/lib/format";

/**
 * Variação vs. período anterior (↑/↓ %). `invert` = subir é ruim (ex.: despesas).
 * `pp` = valor já em pontos percentuais.
 */
export function Delta({
  change,
  invert,
  pp,
  className,
  onColor,
}: {
  change: number | null | undefined;
  invert?: boolean;
  pp?: number | null;
  className?: string;
  /** usar em cards coloridos (texto herda a cor) */
  onColor?: boolean;
}) {
  if (pp !== undefined) {
    if (pp == null) return null;
    const good = invert ? pp < 0 : pp > 0;
    const Icon = Math.abs(pp) < 0.05 ? Minus : pp > 0 ? ArrowUpRight : ArrowDownRight;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-mono text-[11.5px] font-medium",
          onColor ? "" : Math.abs(pp) < 0.05 ? "text-fg-3" : good ? "text-mint" : "text-coral",
          className,
        )}
      >
        <Icon className="size-3.5" />
        {Math.abs(pp) >= 100 ? (pp > 0 ? "+99+ p.p." : "−99+ p.p.") : `${pp > 0 ? "+" : ""}${pp.toFixed(1).replace(".", ",")} p.p.`}
      </span>
    );
  }
  if (change === undefined) return null;
  if (change === null)
    return <span className={cn("font-mono text-[11.5px] font-medium", onColor ? "" : "text-mint", className)}>novo</span>;
  const flat = Math.abs(change) < 0.005;
  const up = change > 0;
  const good = invert ? !up : up;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 font-mono text-[11.5px] font-medium",
        onColor ? "" : flat ? "text-fg-3" : good ? "text-mint" : "text-coral",
        className,
      )}
      title="Variação vs. período anterior"
    >
      <Icon className="size-3.5" />
      {flat ? "0%" : fmtChange(change)}
    </span>
  );
}

/** +12% / −8% ; variações acima de 10× viram multiplicador ("31×") para não poluir */
export function fmtChange(change: number) {
  const up = change > 0;
  if (Math.abs(change) >= 10) return `${up ? "" : "−"}${Math.round(Math.abs(change) + (up ? 1 : 0)).toLocaleString("pt-BR")}×`;
  return `${up ? "+" : "−"}${percent(Math.abs(change))}`;
}

/** Valor em R$ para KPIs: compacto só a partir de R$ 10 mil (evita "R$ 13,4" ambíguo) */
export function kpiMoney(cents: number) {
  return Math.abs(cents) >= 1_000_000 ? moneyCompact(cents) : money(cents);
}

/** Card escuro de KPI com número grande em Bricolage */
export function Kpi({
  label,
  value,
  delta,
  hint,
  icon,
  className,
  accent,
}: {
  label: ReactNode;
  value: ReactNode;
  delta?: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  className?: string;
  accent?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-[22px] border-[.5px] border-line-2 bg-card p-4 shadow-mat sm:p-5",
        className,
      )}
    >
      {accent && <i className="absolute inset-x-0 top-0 h-px opacity-70" style={{ background: accent }} />}
      <div className="flex items-center gap-2">
        {icon && (
          <span className="grid grid-cols-1 size-6 place-items-center rounded-full bg-sunken text-fg-2 [&_svg]:size-3.5" style={accent ? { color: accent } : undefined}>
            {icon}
          </span>
        )}
        <span className="eyebrow truncate !text-[10.5px] !text-fg-3">{label}</span>
      </div>
      <div className="mt-3 truncate font-display text-[22px] font-bold leading-none tracking-[-0.045em] sm:text-[26px] xl:text-[30px]">{value}</div>
      {(delta || hint) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-fg-3">
          {delta}
          {hint && <span className="truncate">{hint}</span>}
        </div>
      )}
    </div>
  );
}

/** Barra horizontal de progresso/participação */
export function Meter({ value, color = "var(--color-mint)", className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)}>
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-soft"
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }}
      />
    </div>
  );
}

/** Título de seção dentro da página */
export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-3", className)}>
      <h2 className="font-display text-xl font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

const STATUS_TONE: Record<string, BadgeTone> = {
  // lojas
  ACTIVE: "mint",
  PENDING: "amber",
  SUSPENDED: "danger",
  // transações
  PAID: "mint",
  REFUNDED: "lavender",
  FAILED: "danger",
  CANCELLED: "neutral",
  // destaques
  LIVE: "mint",
  SCHEDULED: "sky",
  PENDING_REVIEW: "amber",
  PENDING_PAYMENT: "neutral",
  REJECTED: "danger",
  EXPIRED: "neutral",
  // assinaturas
  FREE: "neutral",
  TRIAL: "sky",
  PAST_DUE: "coral",
};

export function StatusBadge({ status, label, className }: { status: string; label: ReactNode; className?: string }) {
  return (
    <Badge tone={STATUS_TONE[status] ?? "neutral"} className={className}>
      {label}
    </Badge>
  );
}

/** Link de paginação simples */
export function Pager({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-1 pt-4 text-[13px] text-fg-3">
      <span>
        Página {page} de {pages}
      </span>
      <div className="flex gap-2">
        {page > 1 && (
          <Link className="rounded-full bg-sunken px-3.5 py-1.5 text-fg-2 shadow-hi hover:text-fg" href={hrefFor(page - 1)}>
            ← Anterior
          </Link>
        )}
        {page < pages && (
          <Link className="rounded-full bg-sunken px-3.5 py-1.5 text-fg-2 shadow-hi hover:text-fg" href={hrefFor(page + 1)}>
            Próxima →
          </Link>
        )}
      </div>
    </div>
  );
}

/** Monta query string ignorando vazios */
export function qs(params: Record<string, string | number | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
}

/** Primeiro valor de um searchParam */
export function sp(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
