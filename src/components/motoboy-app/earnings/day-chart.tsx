"use client";

import { useState } from "react";
import { card, upper } from "@/components/motoboy/ui";
import type { EarningsView } from "@/lib/courier/earnings-text";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { dayBars } from "./bars";

const name = (day: string, weekday: "long" | "narrow") => new Intl.DateTimeFormat("pt-BR", { weekday, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const full = (day: string) => `${upper(name(day, "long"))}, ${day.slice(8)}/${day.slice(5, 7)}`;

/** Quanto entrou por dia. Só mostra o que foi: sem meta e sem comparar com outro período. A lista de baixo traz os mesmos valores em texto */
export function DayChart({ view: v }: { view: EarningsView }) {
  const bars = dayBars(v.range.from, v.range.to, v.lines);
  const [pick, setPick] = useState<string | null>(null);
  if (v.period === "dia" || !bars.length) return null;
  const month = bars.length > 7;
  const on = bars.find((b) => b.day === pick) ?? bars.find((b) => b.day === v.today) ?? bars.findLast((b) => b.cents > 0)!;
  return (
    <section aria-label="Quanto entrou por dia" className={card}>
      <h2 className="text-[13.5px] font-semibold text-fg-2">Entrou por dia</h2>
      <p role="status" className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-[14.5px] text-ink">{full(on.day)}</span>
        <b className="text-[18px] font-bold tabular-nums tracking-[-0.02em] text-ink">{money(on.cents)}</b>
      </p>
      <div className="mt-3 flex gap-[2px]">
        {bars.map((b) => (
          <button key={b.day} type="button" aria-pressed={b.day === on.day} aria-label={`${full(b.day)}: ${money(b.cents)}`} onClick={() => setPick(b.day)} onPointerEnter={(e) => e.pointerType === "mouse" && setPick(b.day)} className="grid min-w-0 flex-1 gap-1.5 rounded-[6px]">
            <span className={cn("flex h-28 items-end justify-center border-b border-line-2", b.day === on.day && "rounded-t-[6px] bg-sunken")}>
              {b.cents > 0 && <span className={cn("block w-full max-w-7 rounded-t-[4px] bg-mint", b.day !== on.day && "opacity-75")} style={{ height: `max(3px, ${b.part * 100}%)` }} />}
            </span>
            <span className={cn("h-4 whitespace-nowrap text-center text-[12px] leading-4 tabular-nums", b.day === on.day ? "font-semibold text-ink" : "text-fg-2")}>
              {month ? (Number(b.day.slice(8)) % 7 === 1 ? <span className="-mx-2 block">{Number(b.day.slice(8))}</span> : "") : name(b.day, "narrow")}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
