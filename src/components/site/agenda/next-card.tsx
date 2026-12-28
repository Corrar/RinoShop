"use client";

import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { dayName, monthTitle } from "@/lib/calendar-grid";
import { hoursText, orderHref, type MyAgendaItem } from "@/lib/my-agenda";
import { slotDay } from "@/lib/preferred-slot";
import { cn } from "@/lib/utils";
import { Note } from "./agenda-row";

const action = "hit-y press relative inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full text-[13.5px] font-semibold";

/** O próximo horário, em destaque */
export function NextCard({ item: i, token, now, onAdd, className }: { item: MyAgendaItem; token: string | null; now: Date; onAdd: (item: MyAgendaItem) => void; className?: string }) {
  return (
    <section aria-labelledby="proximo" className={cn("rise rounded-[24px] bg-card p-4 shadow-float sm:rounded-[28px] sm:p-5", className)}>
      <div className="flex items-start gap-3.5 sm:gap-4">
        <span aria-hidden className="grid w-[56px] shrink-0 overflow-hidden rounded-[15px] bg-sunken text-center max-[379px]:hidden sm:w-[62px]">
          <span className="bg-coral py-[3px] text-[11px] font-semibold uppercase leading-4 tracking-[.06em] text-white">{monthTitle(i.day).slice(0, 3)}</span>
          <span className="py-1.5 text-[25px] font-semibold leading-7 tracking-[-0.03em] tabular-nums text-ink">{Number(i.day.slice(8, 10))}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h2 id="proximo" className="text-[12.5px] font-semibold text-fg-2 sm:text-[13px]">
              Próximo horário
            </h2>
            <Note item={i} now={now} />
          </div>
          <p className="mt-0.5 text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink sm:text-[22px]">
            {dayName(i.day, slotDay(now, 0, i.tz))}
            <span className="block tabular-nums">{hoursText(i)}</span>
          </p>
          <p className="mt-1.5 truncate text-[14px] font-semibold text-ink">{i.store.name}</p>
          <p className="line-clamp-2 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
            {i.services}
            {i.professional && <> · com {i.professional}</>}
          </p>
        </div>
      </div>
      <div className="mt-3.5 flex gap-2">
        <Link href={orderHref(i, token)} className={cn(action, "flex-1 bg-ink px-4 text-on-ink sm:flex-none sm:px-7")}>
          Ver
        </Link>
        {i.time && !i.enrollmentId && (
          <button type="button" onClick={() => onAdd(i)} className={cn(action, "flex-[2] bg-sunken px-3 text-ink hover:bg-raised sm:flex-none sm:px-5")}>
            <CalendarPlus aria-hidden className="size-4" /> Pôr na minha agenda
          </button>
        )}
      </div>
    </section>
  );
}
