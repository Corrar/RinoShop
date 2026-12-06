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
        "flex flex-col gap-3 rounded-3xl border-[.5px] p-4 sm:flex-row sm:items-center sm:gap-5",
        reached ? "border-amber/40 bg-amber/10" : "border-line-2 bg-card",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
          <span className="font-medium">
            {reached ? `Você chegou ao limite de ${noun} do seu plano` : `${used} de ${max} ${noun} usados`}
          </span>
          <span className="font-mono text-xs text-fg-3">
            {used}/{max}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className={cn("h-full rounded-full", reached ? "bg-amber" : "bg-mint")} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <Link
        href="/painel/plano"
        className={cn(
          "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-[13px] font-semibold",
          reached ? "bg-amber text-ink" : "bg-sunken text-fg-2 hover:text-fg",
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
    <p role="status" className="animate-fade-up rounded-2xl bg-mint/12 px-4 py-3 text-[13.5px] font-medium text-mint">
      {message}
    </p>
  );
}
