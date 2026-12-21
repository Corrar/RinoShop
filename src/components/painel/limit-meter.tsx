import Link from "next/link";
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Uso do limite do plano (produtos/cupons) com chamada para upgrade */
export function LimitMeter({
  used,
  max,
  noun,
  className,
  inApp = false,
}: {
  used: number;
  max: number | null;
  noun: string;
  className?: string;
  /** app da Play Store: só o medidor, sem convite para trocar de plano */
  inApp?: boolean;
}) {
  if (max == null) return null;
  const reached = used >= max;
  const pct = Math.min(100, Math.round((used / Math.max(1, max)) * 100));
  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-[24px] bg-card p-4 shadow-float sm:flex-row sm:items-center sm:gap-5 sm:p-5",
        reached && "ring-[1.5px] ring-coral/40",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[14.5px] font-semibold text-ink">
            {reached ? `Você chegou ao limite de ${noun} do seu plano` : `${used} de ${max} ${noun} do plano`}
          </span>
          <span className="text-[13px] font-semibold text-fg-2 tabular-nums">{pct}%</span>
        </div>
        <div className="mt-2.5 h-[6px] overflow-hidden rounded-full bg-sunken">
          <div className={cn("h-full rounded-full", reached ? "bg-coral" : "bg-ink")} style={{ width: `${pct}%` }} />
        </div>
      </div>
      {!inApp && <Link
        href="/painel/plano"
        className={cn(
          "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors",
          reached ? "bg-ink text-on-ink hover:opacity-90" : "border-[1.5px] border-ink text-ink hover:bg-sunken/60",
        )}
      >
        <Crown className="size-4" /> {reached ? "Aumentar limite" : "Ver planos"}
      </Link>}
    </div>
  );
}

/** Aviso de "salvo" vindo de ?salvo=... */
export function SavedToast({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p
      role="status"
      className="animate-fade-up rounded-[20px] bg-mint-soft px-5 py-3 text-[14px] font-semibold text-[#2e7d4f]"
    >
      {message}
    </p>
  );
}
