import type { ReactNode } from "react";
import { cn, readableOn } from "@/lib/utils";

/**
 * Card colorido de métrica (referência: cards INSTAGRAM / META ADS / DIRETO do fivebot).
 * `color` = fundo vívido (ex.: var(--color-amber) ou "#FFB938"). Sem cor = card escuro.
 */
export function StatCard({
  label,
  value,
  caption,
  icon,
  color,
  rows,
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  icon?: ReactNode;
  color?: string;
  rows?: { label: ReactNode; value: ReactNode; hint?: ReactNode }[];
  className?: string;
  children?: ReactNode;
}) {
  const vivid = Boolean(color);
  const fg = color && color.startsWith("#") ? readableOn(color) : vivid ? "#0B0B0B" : undefined;
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col rounded-[26px] p-5 transition-transform duration-300 ease-spring hover:-translate-y-0.5",
        vivid ? "shadow-vivid" : "border-[.5px] border-line-2 bg-card shadow-mat",
        className,
      )}
      style={vivid ? { background: color, color: fg } : undefined}
    >
      <div className="flex items-center gap-2">
        {icon && (
          <span
            className={cn(
              "grid size-7 place-items-center rounded-full [&_svg]:size-3.5",
              vivid ? "bg-white/45" : "bg-sunken text-fg-2",
            )}
          >
            {icon}
          </span>
        )}
        <span className={cn("eyebrow !text-[11px]", vivid && "!text-current opacity-75")}>{label}</span>
      </div>
      <div className="mt-4 font-display text-[40px] font-bold leading-none tracking-[-0.045em]">{value}</div>
      {caption && <div className={cn("mt-1 text-[13px]", vivid ? "opacity-70" : "text-fg-3")}>{caption}</div>}
      {rows && rows.length > 0 && (
        <dl
          className={cn(
            "mt-5 grid gap-1.5 border-t pt-3 text-[13px]",
            vivid ? "border-black/10" : "border-line",
          )}
        >
          {rows.map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <dt className={vivid ? "opacity-75" : "text-fg-2"}>{r.label}</dt>
              <dd className="flex items-baseline gap-2 font-semibold">
                {r.value}
                {r.hint && <span className={cn("text-[11px] font-medium", vivid ? "opacity-60" : "text-fg-3")}>{r.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  );
}
