"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { MonthGrid, type MonthGridProps } from "@/components/agenda/month-grid";
import { DayHead, Timeline } from "@/components/agenda/timeline";
import type { AgendaTone } from "@/lib/agenda-colors";
import { weekDays } from "@/lib/agenda-views";
import { addDays, dayTitle, rangeTitle } from "@/lib/calendar-grid";
import { chipTime, isOver, itemKey, myEvents, myHours, type MyAgendaItem } from "@/lib/my-agenda";
import { minutesNow, slotDay } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

const CARD = "overflow-hidden rounded-[24px] bg-card shadow-float sm:rounded-[28px]";
const ARROW = "hit relative grid size-9 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-hover aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent [&_svg]:size-5";

export const plural = (n: number) => `${n} ${n === 1 ? "horário" : "horários"}`;

export function TodayButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="hit-y press relative h-8 shrink-0 rounded-full bg-sunken px-3 text-[12.5px] font-semibold text-ink hover:bg-raised">
      Hoje
    </button>
  );
}

type Shared = { byDay: ReadonlyMap<string, readonly MyAgendaItem[]>; tones: Record<string, AgendaTone>; now: Date };

/** O mês com cada horário na cor da loja: a hora no celular; a hora e a loja no computador */
export function MonthBoard({ byDay, tones, now, ...grid }: Shared & Omit<MonthGridProps, "renderDay" | "size" | "label" | "className">) {
  return (
    <section aria-label="Calendário" className={cn(CARD, "px-2 pb-2 pt-1.5 sm:px-4 sm:pb-3 sm:pt-3")}>
      <MonthGrid
        {...grid}
        label="Seus horários no mês"
        size="large"
        className="[--cell-lg:98px] [--cell:58px] [&>div:first-child]:px-2"
        renderDay={(day) => {
          const list = byDay.get(day);
          if (!list) return null;
          return (
            <span aria-hidden className="grid w-full grid-cols-[minmax(0,1fr)] gap-[2px]">
              {list.slice(0, 2).map((i) => {
                const over = isOver(i, now);
                return (
                  <span
                    key={itemKey(i)}
                    data-agenda={tones[i.store.id]}
                    className={cn(
                      "block w-full truncate rounded-[5px] text-center text-[11px] font-semibold leading-[16px] tabular-nums lg:px-1 lg:text-left",
                      over ? "bg-sunken text-fg-2" : "bg-(--ag-soft) text-(--ag-ink)",
                      !over && i.status === "NEW" && "outline-1 -outline-offset-1 outline-dashed outline-(--ag)",
                    )}
                  >
                    {chipTime(i)}
                    <span className="font-medium max-lg:hidden"> {i.store.name}</span>
                  </span>
                );
              })}
              {list.length > 2 && <span className="text-[11px] font-medium leading-[14px] text-fg-2 lg:px-1 lg:text-left">mais {list.length - 2}</span>}
            </span>
          );
        }}
      />
    </section>
  );
}

/** A semana em linha do tempo: 3 dias no celular, 7 no computador. O bloco abre o pedido; o alto do dia, a lista dele */
export function WeekBoard({ byDay, tones, now, tz, wide, at, onAt, today, min, max, onOpen, onDay, className }: Shared & { tz: StoreZone; wide: boolean; at: string; onAt: (day: string) => void; today: string; min: string; max: string; onOpen: (id: string) => void; onDay: (day: string) => void; className?: string }) {
  const days = weekDays(at, wide);
  const items = days.flatMap((d) => byDay.get(d) ?? []);
  const events = myEvents(items, tones, now);
  const open = [myHours(events)];
  const go = (dir: 1 | -1) => {
    if (dir > 0 ? days[days.length - 1] < max : days[0] > min) onAt(addDays(at, dir * days.length));
  };
  return (
    <section aria-label="Semana" className={cn(CARD, className)}>
      <header className="flex min-h-[60px] items-center gap-1 px-4 py-2 sm:px-5">
        <div className="mr-auto min-w-0 leading-tight" aria-live="polite">
          <h2 className="truncate text-[17px] font-bold tracking-[-0.02em] text-ink">{rangeTitle(days)}</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-2">{items.length ? plural(items.length) : "Nada marcado"}</p>
        </div>
        {!days.includes(today) && <TodayButton onClick={() => onAt(today)} />}
        <button type="button" onClick={() => go(-1)} aria-disabled={days[0] <= min} aria-label={wide ? "Semana anterior" : "Dias anteriores"} className={ARROW}>
          <ChevronLeft aria-hidden />
        </button>
        <button type="button" onClick={() => go(1)} aria-disabled={days[days.length - 1] >= max} aria-label={wide ? "Próxima semana" : "Próximos dias"} className={cn(ARROW, "-mr-2")}>
          <ChevronRight aria-hidden />
        </button>
      </header>
      <Timeline
        label={`Horários de ${rangeTitle(days)}`}
        className={cn("border-t border-line", wide ? "max-h-[max(460px,calc(100dvh-300px))]" : "max-h-[max(380px,calc(100dvh-400px))]")}
        columns={days.map((d) => {
          const loose = (byDay.get(d) ?? []).filter((i) => !i.time);
          return {
            id: d,
            day: d,
            label: [dayTitle(d), ...loose.map((i) => `${chipTime(i)}: ${i.services}, ${i.store.name}`)].join(", "),
            open,
            head: (
              <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] justify-items-center gap-[2px] px-[3px] pb-1">
                <DayHead day={d} today={today} />
                {loose.map((i) => (
                  <span key={itemKey(i)} data-agenda={tones[i.store.id]} className={cn("w-full truncate rounded-[5px] px-1 text-center text-[11px] font-semibold leading-[16px]", isOver(i, now) ? "bg-sunken text-fg-2" : "bg-(--ag-soft) text-(--ag-ink)")}>
                    {chipTime(i)}
                  </span>
                ))}
              </span>
            ),
          };
        })}
        events={events}
        now={{ day: slotDay(now, 0, tz), minute: minutesNow(now, tz) }}
        step={30}
        columnMin={wide ? 64 : 88}
        scrollKey={days[0]}
        onEvent={onOpen}
        onHead={onDay}
        onSwipe={wide ? undefined : go}
      />
    </section>
  );
}
