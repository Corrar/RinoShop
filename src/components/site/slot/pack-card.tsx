"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { fromMinutes, toMinutes } from "@/lib/booking";
import { dayName } from "@/lib/calendar-grid";
import { yourVisits, type VisitWord } from "@/lib/monthly";
import { parseSlot, slotDay, slotPassed } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

/** O que a tela recebe de lib/clients/pack-visits.ts */
export type PackView = { word: VisitWord; of: number | null; own: number | null; visits: { id: string; slot: string; minutes: number; professionalName: string | null; done: boolean; n: number | null }[] };

/** quantas aparecem antes de "Ver todas" */
const SHOWN = 4;

/** As que ainda vêm, para a tela saber se precisa continuar consultando */
export const packAhead = (pack: Pick<PackView, "visits"> | null | undefined, now: Date, tz: StoreZone) => (pack?.visits ?? []).filter((v) => !v.done && !slotPassed(parseSlot(v.slot)!, now, tz));

/** As consultas que a loja já marcou pelo pacote deste pedido */
export function PackCard({ pack, now, tz }: { pack: PackView; now: Date; tz: StoreZone }) {
  const [all, setAll] = useState(false);
  if (!pack.visits.length) return null;
  const today = slotDay(now, 0, tz);
  const ahead = packAhead(pack, now, tz);
  const first = (ahead.length ? ahead : pack.visits.slice(-SHOWN)).slice(0, SHOWN);
  const list = all ? pack.visits : first;
  return (
    <section aria-labelledby="do-pacote" className="overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[22px]">
      <div className="flex min-h-11 items-center justify-between gap-3 px-3.5 pt-1.5 sm:px-5 sm:pt-2.5">
        <h2 id="do-pacote" className="min-w-0 truncate text-[15px] font-semibold text-ink sm:text-[16px]">
          {yourVisits(pack.word)}
        </h2>
        <Link href="/agenda" className="inline-flex min-h-11 shrink-0 items-center text-[13px] font-semibold text-coral-deep">
          Minha agenda
        </Link>
      </div>
      <ul className="divide-y divide-line px-3.5 pb-1.5 sm:px-5">
        {list.map((v) => {
          const s = parseSlot(v.slot)!;
          const over = !ahead.includes(v);
          return (
            <li key={v.id} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
              <span className="grid min-w-0 leading-tight">
                <b className={cn("text-[14.5px] font-semibold", over ? "text-fg-2" : "text-ink")}>{dayName(s.day, today)}</b>
                <span className="mt-0.5 text-[13px] tabular-nums text-fg-2 [overflow-wrap:anywhere]">
                  {s.time} às {fromMinutes((toMinutes(s.time!) + v.minutes) % 1440)}
                  {v.professionalName && <> · com {v.professionalName}</>}
                </span>
              </span>
              {v.n && pack.of && (
                <span className={cn("shrink-0 rounded-full bg-sunken px-2.5 py-1 text-[12.5px] font-semibold tabular-nums", over ? "text-fg-2" : "text-ink")}>
                  {v.n} de {pack.of}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {pack.visits.length > first.length && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-line text-[13.5px] font-semibold text-ink transition-colors hover:bg-hover">
          {all ? "Ver menos" : "Ver todas"}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", all && "rotate-180")} />
        </button>
      )}
    </section>
  );
}
