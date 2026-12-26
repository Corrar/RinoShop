import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { money, moneyCompact, percent } from "@/lib/format";
import { Emoji } from "@/components/brand/emoji";
import { offAppReason } from "./texts";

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
          "inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11.5px] font-semibold tabular-nums",
          onColor ? "" : Math.abs(pp) < 0.05 ? "bg-sunken text-fg-2" : good ? "bg-mint-soft text-mint-deep" : "bg-coral-soft text-coral",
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
    return (
      <span
        className={cn(
          "inline-flex rounded-full px-1.5 py-px text-[11.5px] font-semibold",
          onColor ? "" : "bg-mint-soft text-mint-deep",
          className,
        )}
      >
        novo
      </span>
    );
  const flat = Math.abs(change) < 0.005;
  const up = change > 0;
  const good = invert ? !up : up;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11.5px] font-semibold tabular-nums",
        onColor ? "" : flat ? "bg-sunken text-fg-2" : good ? "bg-mint-soft text-mint-deep" : "bg-coral-soft text-coral",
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

/** "Margem de 50%, +12% vs. …": o que vem depois do lucro no Caixa (vazio quando não há margem nem comparação) */
export function profitDetail(margin: number | null, change: number | null | undefined, vs: string | null) {
  const delta =
    !vs || change === undefined
      ? null
      : change === null
        ? // null = o período comparado deu zero; outros meses podem ter tido venda
          "sem resultado no período anterior para comparar"
        : Math.abs(change) < 0.005
          ? `estável ${vs}`
          : `${fmtChange(change)} ${vs}`;
  const text = [margin != null ? `Margem de ${percent(margin)}` : null, delta].filter(Boolean).join(", ");
  return text && `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** Valor em R$ para KPIs: compacto só a partir de R$ 10 mil (evita "R$ 13,4" ambíguo) */
export function kpiMoney(cents: number) {
  return Math.abs(cents) >= 1_000_000 ? moneyCompact(cents) : money(cents);
}

/** "Loja suspensa", "Categoria oculta"…: o cliente não encontra esta loja no app. Nada quando ela está no ar */
export function OffAppBadge({ store, className }: { store: Parameters<typeof offAppReason>[0]; className?: string }) {
  const reason = offAppReason(store);
  return (
    reason && (
      <Badge tone="danger" className={className}>
        {reason[0].toUpperCase() + reason.slice(1)}
      </Badge>
    )
  );
}

/** Card branco de KPI: ícone em chip colorido suave, número grande em ink */
export function Kpi({
  label,
  value,
  delta,
  hint,
  icon,
  emoji,
  className,
  accent,
}: {
  label: ReactNode;
  value: ReactNode;
  delta?: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  /** ilustração 3D no lugar do ícone */
  emoji?: string;
  className?: string;
  accent?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-[20px] bg-card shadow-float p-4 sm:p-5",
        className,
      )}
    >
      {accent && <i className="absolute inset-x-0 top-0 h-[3px]" style={{ background: accent }} aria-hidden />}
      <div className="flex items-center gap-2">
        {emoji && <Emoji char={emoji} className="shrink-0 text-[20px]" />}
        {!emoji && icon && (
          <span
            className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 [&_svg]:size-3.5"
            style={accent ? { color: accent, background: `color-mix(in srgb, ${accent} 12%, white)` } : undefined}
          >
            {icon}
          </span>
        )}
        <span className="truncate text-[12.5px] font-medium text-fg-2">{label}</span>
      </div>
      {/* a letra acompanha a largura do cartão: um valor de até R$ 999 mil aparece inteiro */}
      <div className="@container mt-3">
        <div className="whitespace-nowrap text-[clamp(16px,14cqw,28px)] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums">{value}</div>
      </div>
      {(delta || hint) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-2">
          {delta}
          {hint && <span className="truncate">{hint}</span>}
        </div>
      )}
    </div>
  );
}

/** campos de filtro escondidos no celular até abrir o botão "Filtros" (FilterToggle; o form precisa de `group/f`) */
export const filterItem = "max-lg:hidden max-lg:group-data-[open=true]/f:block";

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
      <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">{children}</h2>
      {action}
    </div>
  );
}

const STATUS_TONE: Record<string, BadgeTone> = {
  // lojas
  ACTIVE: "mint",
  PENDING: "amber",
  SUSPENDED: "danger",
  // (REJECTED, de loja e de destaque, está mais abaixo)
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
    <div className="flex items-center justify-between gap-3 px-1 pt-4 text-[13px] text-fg-2">
      <span>
        Página {page} de {pages}
      </span>
      <div className="flex gap-2">
        {page > 1 && (
          <Link className="rounded-[20px] bg-card shadow-float px-3.5 py-1.5 font-medium text-fg hover:border-coral hover:text-coral" href={hrefFor(page - 1)}>
            ← Anterior
          </Link>
        )}
        {page < pages && (
          <Link className="rounded-[20px] bg-card shadow-float px-3.5 py-1.5 font-medium text-fg hover:border-coral hover:text-coral" href={hrefFor(page + 1)}>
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
