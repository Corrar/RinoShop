import Link from "next/link";
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Uso do limite do plano (produtos/cupons) com chamada para upgrade */
export function LimitMeter({
  used,
  max,
  noun,
  className,
}: {
  used: number;
  max: number | null;
  noun: string;
  className?: string;
}) {
  if (max == null) return null;
  const reached = used >= max;
  const pct = Math.min(100, Math.round((used / Math.max(1, max)) * 100));
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:gap-5",
        reached ? "border-amber/40 bg-[#FFF8E6]" : "border-line bg-white",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
          <span className="font-medium text-ink">
            {reached ? `Você chegou ao limite de ${noun} do seu plano` : `${used} de ${max} ${noun} usados`}
          </span>
          <span className="text-xs font-semibold text-fg-2 tabular-nums">
            {used}/{max}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className={cn("h-full rounded-full", reached ? "bg-amber" : "bg-coral")} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <Link
        href="/painel/plano"
        className={cn(
          "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[10px] px-4 text-[13px] font-semibold transition-colors",
          reached ? "bg-coral text-white hover:brightness-95" : "border border-line-2 bg-white text-fg hover:bg-hover",
        )}
      >
        <Crown className="size-4" /> {reached ? "Fazer upgrade" : "Ver planos"}
      </Link>
    </div>
  );
}

/** Aviso de "salvo" vindo de ?salvo=... */
export function SavedToast({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p
      role="status"
      className="animate-fade-up rounded-xl border border-mint/30 bg-mint-soft px-4 py-3 text-[13.5px] font-medium text-[#2e7d4f]"
    >
      {message}
    </p>
  );
}
