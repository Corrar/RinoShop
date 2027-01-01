"use client";

import { useState, useTransition } from "react";
import { setReturn } from "@/app/painel/clientes/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { addDays } from "@/lib/calendar-grid";
import { whenText } from "@/lib/clients/forms";
import { RETURN_LIMIT } from "@/lib/clients/light-rules";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

const pill = "h-11 rounded-full border border-line-2 bg-card px-1 text-[14px] font-medium text-ink transition-colors hover:bg-hover disabled:opacity-50";

/** Um toque já marca. `open` false: só dá para tirar */
export function ReturnPicker({ id, day, due, today, open }: { id: string; day: string | null; due: boolean; today: string; open: boolean }) {
  const [pending, start] = useTransition();
  const [other, setOther] = useState<string | null>(null);
  const save = (d: string | null) =>
    start(async () => {
      const r = await runAction(() => setReturn(id, d));
      if (r?.ok) setOther(null);
    });
  return (
    <div className="grid gap-3">
      {day && (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className={cn("rounded-full px-3.5 py-1.5 text-[15px] first-letter:uppercase font-semibold tabular-nums", due ? "bg-amber-soft text-amber-deep" : "bg-sunken text-ink")}>
            {whenText(day, today)}
          </p>
          <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={() => save(null)}>
            Tirar
          </Button>
        </div>
      )}
      {open && (
        <div className="grid grid-cols-4 gap-2">
          {[15, 20, 30].map((n) => (
            <button key={n} type="button" className={pill} disabled={pending} onClick={() => save(addDays(today, n))}>
              {n} dias
            </button>
          ))}
          <button type="button" aria-label="Outro dia" aria-expanded={other !== null} className={pill} disabled={pending} onClick={() => setOther(other === null ? "" : null)}>
            Outro
          </button>
        </div>
      )}
      {open && other !== null && (
        <div className="flex items-center gap-2">
          <Input type="date" aria-label="Dia da volta" value={other} min={addDays(today, 1)} max={addDays(today, RETURN_LIMIT)} onChange={(e) => setOther(e.target.value)} className="text-[16px]" />
          <Button type="button" variant="ink" className="h-11 shrink-0" disabled={pending || !other} onClick={() => save(other)}>
            Marcar
          </Button>
        </div>
      )}
    </div>
  );
}
