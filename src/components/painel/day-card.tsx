import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { WeekBars, type WeekPoint } from "./week-bars";

export type DayCell = { label: string; value: number; href: string; alert?: boolean };

/**
 * O cartão do dia, no topo do início: um número grande, a semana em barras e a fila de pedidos
 * (cada número abre a coluna dele no quadro). Fundo preto: é o único da tela.
 */
export function DayCard({
  label,
  prefix,
  value,
  note,
  chart,
  points,
  cells,
  children,
}: {
  label: string;
  /** "R$", menor que o número */
  prefix?: string;
  value: string;
  note: string;
  chart: string;
  points: WeekPoint[];
  cells: DayCell[];
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="hoje"
      className="theme-ink @container [&_:focus-visible]:outline-white relative isolate rounded-[32px] bg-ink p-5 text-on-ink shadow-[0_24px_48px_-28px_rgb(0_0_0/.6)] sm:p-7"
    >
      <h2 id="hoje" className="text-[14px] font-medium tracking-normal text-white/65">
        {label}
      </h2>
      <p className="mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap font-bold leading-none tracking-[-0.045em] tabular-nums">
        {prefix && <span className="text-[min(24px,7cqi)] font-semibold tracking-[-0.02em] text-white/55">{prefix}</span>}
        <span className="text-[min(56px,15cqi)]">{value}</span>
      </p>
      <p className="mt-2.5 text-[14px] leading-snug text-white/65">{note}</p>
      {/* semana zerada não vira um gráfico vazio */}
      {points.some((p) => p.value > 0) && (
        <>
          <p className="mt-5 text-[13px] font-medium text-white/65" aria-hidden>
            {chart}, últimos 7 dias
          </p>
          <WeekBars label={chart} points={points} tone="dark" className="mt-3 h-[84px]" />
        </>
      )}
      <ul className="mt-6 flex gap-2">
        {cells.map((c) => (
          <li key={c.label} className="min-w-0 flex-1">
            <Link
              href={c.href}
              className={cn(
                "grid gap-1 rounded-[20px] px-3 py-3 leading-none transition-[background-color,transform] active:scale-[.97]",
                c.alert ? "bg-coral hover:bg-[#d4402a]" : "bg-white/[.08] hover:bg-white/[.14]",
              )}
            >
              <b className="text-[24px] font-bold tracking-[-0.03em] tabular-nums">{c.value}</b>
              <span className={cn("truncate text-[min(13px,4.1cqi)] font-medium leading-tight", c.alert ? "text-white" : "text-white/65")}>{c.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {children && <div className="-mb-2 mt-3 sm:-mb-3">{children}</div>}
    </section>
  );
}
