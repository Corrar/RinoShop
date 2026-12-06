import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Primitivos visuais dos painéis (lojista e admin) no estilo "Portal do Parceiro" do iFood:
 * cards brancos com borda clara, ícone em chip colorido suave, número grande em ink,
 * abas com sublinhado vermelho e filtros em pílula contornada.
 */

export type Tone = "coral" | "mint" | "amber" | "lavender" | "sky" | "pink" | "slate";

/** cor (linhas/ícones), fundo suave e texto legível sobre o fundo suave */
export const TONES: Record<Tone, { color: string; soft: string; text: string }> = {
  coral: { color: "#EA1D2C", soft: "#FDECEE", text: "#C8102E" },
  mint: { color: "#50A773", soft: "#E9F6EE", text: "#2E7D4F" },
  amber: { color: "#F5A400", soft: "#FFF5D9", text: "#946200" },
  lavender: { color: "#8C3FE6", soft: "#F3ECFD", text: "#6B2BC0" },
  sky: { color: "#2F80ED", soft: "#EAF2FE", text: "#1D62C2" },
  pink: { color: "#E0457B", soft: "#FCEBF1", text: "#B42D5D" },
  slate: { color: "#717171", soft: "#F2F2F2", text: "#3E3E3E" },
};

/** Cores de séries/gráficos em fundo claro */
export const CHART = {
  red: "#EA1D2C",
  green: "#50A773",
  amber: "#F5A400",
  purple: "#8C3FE6",
  blue: "#2F80ED",
  pink: "#E0457B",
  grey: "#A6A6A6",
  grid: "#EEEEEE",
  axis: "#A6A6A6",
};

/** Paleta clara (substitui VIVID, pensada para o tema escuro) — mesmas chaves */
export const PALETTE = {
  amber: "#F5A400",
  lavender: "#8C3FE6",
  mint: "#50A773",
  coral: "#EA1D2C",
  pink: "#E0457B",
  sky: "#2F80ED",
  bone: "#BDBDBD",
} as const;

/** Ícone redondo com fundo suave da cor */
export function IconChip({
  tone = "slate",
  size = "md",
  className,
  children,
}: {
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
  children: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full",
        size === "sm" && "size-7 [&_svg]:size-3.5",
        size === "md" && "size-9 [&_svg]:size-[18px]",
        size === "lg" && "size-11 [&_svg]:size-5",
        className,
      )}
      style={{ background: t.soft, color: t.text }}
    >
      {children}
    </span>
  );
}

/** Card de métrica por canal: branco, faixa de cor no topo, ícone colorido, número grande e linhas */
export function ToneStatCard({
  tone,
  icon,
  label,
  value,
  caption,
  rows,
  share,
  className,
}: {
  tone: Tone;
  icon: ReactNode;
  label: ReactNode;
  value: ReactNode;
  caption?: ReactNode;
  rows?: { label: ReactNode; value: ReactNode; hint?: ReactNode }[];
  /** 0–1: barra fina de participação abaixo do número */
  share?: number;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 transition-shadow hover:shadow-mat",
        className,
      )}
    >
      <i className="absolute inset-x-0 top-0 h-[3px]" style={{ background: t.color }} aria-hidden />
      <div className="flex items-center gap-2.5">
        <IconChip tone={tone}>{icon}</IconChip>
        <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{label}</span>
      </div>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-[34px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums">{value}</span>
      </div>
      {caption && <div className="mt-1.5 text-[13px] text-fg-2">{caption}</div>}
      {share != null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.max(2, Math.min(1, share) * 100)}%`, background: t.color }}
          />
        </div>
      )}
      {rows && rows.length > 0 && (
        <dl className="mt-4 grid gap-2 border-t border-line pt-3.5 text-[13px]">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <dt className="text-fg-2">{r.label}</dt>
              <dd className="flex items-baseline gap-2 font-semibold text-ink tabular-nums">
                {r.value}
                {r.hint && (
                  <span
                    className="min-w-10 rounded-full px-1.5 py-px text-center text-[11px] font-semibold"
                    style={{ background: t.soft, color: t.text }}
                  >
                    {r.hint}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export type TabItem = { label: ReactNode; href: string; active?: boolean; count?: number };

/** Abas com sublinhado vermelho (iFood "Lojas | Itens") */
export function UnderlineTabs({ items, className }: { items: TabItem[]; className?: string }) {
  return (
    <nav className={cn("no-scrollbar flex max-w-full overflow-x-auto border-b border-line", className)}>
      {items.map((it, i) => (
        <Link
          key={i}
          href={it.href}
          scroll={false}
          aria-current={it.active ? "page" : undefined}
          className={cn(
            "relative inline-flex h-11 shrink-0 items-center gap-1.5 px-4 text-[14px] font-medium whitespace-nowrap transition-colors first:pl-1 sm:px-5",
            it.active ? "text-coral" : "text-fg-2 hover:text-ink",
          )}
        >
          {it.label}
          {it.count != null && (
            <span
              className={cn(
                "rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                it.active ? "bg-coral-soft text-coral" : "bg-sunken text-fg-2",
              )}
            >
              {it.count}
            </span>
          )}
          {it.active && <i className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-coral" aria-hidden />}
        </Link>
      ))}
    </nav>
  );
}

/** classes de uma pílula de filtro (contornada; ativa = vermelho suave) */
export function chipClass(active: boolean, className?: string) {
  return cn(
    "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
    active ? "border-coral bg-coral-soft text-coral" : "border-line-2 bg-white text-fg hover:border-fg-3",
    className,
  );
}

/** Filtros em pílula contornada (iFood "Ordenar · Pra retirar · Entrega Grátis") */
export function ChipLinks({ items, className }: { items: TabItem[]; className?: string }) {
  return (
    <nav className={cn("no-scrollbar flex max-w-full gap-2 overflow-x-auto", className)}>
      {items.map((it, i) => (
        <Link
          key={i}
          href={it.href}
          scroll={false}
          aria-current={it.active ? "page" : undefined}
          className={chipClass(Boolean(it.active), "h-8 px-3")}
        >
          {it.label}
          {it.count != null && <span className="text-[11px] tabular-nums opacity-70">{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Barra de progresso fina */
export function Progress({
  value,
  color = "var(--color-coral)",
  className,
  style,
}: {
  value: number;
  color?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)} style={style}>
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-soft"
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }}
      />
    </div>
  );
}
