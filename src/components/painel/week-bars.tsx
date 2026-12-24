import { cn } from "@/lib/utils";

export type WeekPoint = { key: string; value: number; text: string };

const LETTERS = ["D", "S", "T", "Q", "Q", "S", "S"];
const NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const weekday = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();

/**
 * Sete barras, um dia em cada; hoje (a última) em destaque. O valor de cada dia aparece ao
 * passar o mouse, e o leitor de tela recebe a lista inteira.
 */
export function WeekBars({ label, points, className, tone = "ink" }: { label: string; points: WeekPoint[]; className?: string; tone?: "ink" | "dark" }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const dark = tone === "dark";
  return (
    <figure className={cn("m-0", className)}>
      <figcaption className="sr-only">
        {label}: {points.map((p, i) => `${i === points.length - 1 ? "hoje" : NAMES[weekday(p.key)]}, ${p.text}`).join("; ")}.
      </figcaption>
      <div className="flex h-full items-stretch gap-1.5" aria-hidden>
        {points.map((p, i) => {
          const today = i === points.length - 1;
          return (
            <div key={p.key} className="group/bar relative flex min-w-0 flex-1 flex-col items-center gap-2">
              <span className="flex w-full flex-1 items-end justify-center">
                <i
                  style={{ height: `${Math.round((p.value / max) * 100)}%` }}
                  className={cn(
                    "block min-h-[4px] w-full max-w-[26px] origin-bottom rounded-[5px] transition-colors motion-safe:animate-[bar-up_.6s_var(--ease-soft)_both]",
                    today ? "bg-brand" : dark ? "bg-white/20 group-hover/bar:bg-white/40" : "bg-ink/15 group-hover/bar:bg-ink/30",
                  )}
                />
              </span>
              <span className={cn("text-[11px] font-semibold leading-none", today ? (dark ? "text-white" : "text-ink") : dark ? "text-white/55" : "text-fg-3")}>
                {LETTERS[weekday(p.key)]}
              </span>
              <span
                className={cn(
                  "pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums opacity-0 shadow-pop transition-opacity group-hover/bar:opacity-100",
                  i < 2 ? "left-0" : i > 4 ? "right-0" : "left-1/2 -translate-x-1/2",
                  dark ? "bg-white text-[#121211]" : "bg-ink text-on-ink",
                )}
              >
                {p.text}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
