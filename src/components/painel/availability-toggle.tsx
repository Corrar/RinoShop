"use client";

import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/utils";

/**
 * Liga/desliga direto na lista ("À venda" ↔ "Esgotado", "Ligado" ↔ "Pausado"), como
 * pausar um item no cardápio do iFood. Atualiza na hora e confirma com a server action.
 */
export function AvailabilityToggle({
  available,
  action,
  name,
  onLabel = "À venda",
  offLabel = "Esgotado",
}: {
  available: boolean;
  action: () => Promise<unknown>;
  name: string;
  onLabel?: string;
  offLabel?: string;
}) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(available);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name}: ${(on ? onLabel : offLabel).toLowerCase()}. Mudar para ${(on ? offLabel : onLabel).toLowerCase()}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setOn(!on);
          const r = (await action()) as { ok?: boolean; message?: string } | undefined;
          if (r && r.ok === false && r.message) window.alert(r.message);
        })
      }
      className="inline-flex h-9 items-center gap-2 rounded-full pl-1 pr-2 text-[13px] font-semibold transition-colors hover:bg-hover disabled:opacity-70"
    >
      <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", on ? "bg-mint" : "bg-black/15")}>
        <span
          className={cn(
            "absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring",
            on && "translate-x-4",
          )}
        />
      </span>
      <span className={on ? "text-[#2e7d4f]" : "text-fg-2"}>{on ? onLabel : offLabel}</span>
    </button>
  );
}
