import type { ReactNode } from "react";

/** Anel de progresso (0–1) com o texto no meio */
export function Ring({ value, children }: { value: number; children: ReactNode }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-sunken)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={value >= 1 ? "var(--color-mint)" : "var(--color-ink)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          opacity={value > 0 ? 1 : 0}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <b className="text-[15px] font-bold tracking-[-0.02em] tabular-nums text-ink">{children}</b>
    </span>
  );
}
