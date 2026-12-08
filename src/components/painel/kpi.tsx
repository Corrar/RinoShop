import type { ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { cn } from "@/lib/utils";

/** Variação contra o período anterior ("+12%", "novo") */
export function delta(current: number, prev: number) {
  if (!prev) return current > 0 ? { up: true, text: "novo" } : null;
  const d = (current - prev) / prev;
  return { up: d >= 0, text: `${d >= 0 ? "+" : ""}${Math.round(d * 100)}%` };
}

export function Kpi({
  emoji,
  label,
  value,
  caption,
  delta,
  className,
}: {
  emoji: string;
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  delta?: { up: boolean; text: string } | null;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-line bg-white p-3.5 sm:p-4", className)}>
      <div className="flex items-center gap-2">
        <Emoji char={emoji} className="shrink-0 text-[20px]" />
        <span className="truncate text-[12.5px] font-medium text-fg-2">{label}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[24px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums sm:text-[26px]">{value}</span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-semibold [&_svg]:size-3",
              delta.up ? "bg-mint-soft text-[#2e7d4f]" : "bg-coral-soft text-coral",
            )}
            title="Comparado ao período anterior"
          >
            {delta.up ? <TrendingUp /> : <TrendingDown />}
            {delta.text}
          </span>
        )}
      </div>
      <div className="mt-1.5 truncate text-xs text-fg-3">{caption ?? (delta ? "vs. período anterior" : "\u00a0")}</div>
    </div>
  );
}
