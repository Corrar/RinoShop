"use client";

import { CalendarDays, ChevronRight, Lock } from "lucide-react";
import { MonthGrid, type DayInfo } from "@/components/agenda/month-grid";
import { DayHead, ProHead, Timeline, type TimelineGap, type TimelineProps } from "@/components/agenda/timeline";
import type { StoreNow } from "@/components/agenda/use-store-now";
import { blockDays, blockHours, blockText, blockWho, type AgendaBlock, type BoardDay } from "@/lib/agenda-board";
import { fromMinutes } from "@/lib/booking";
import { agendaLimits, dayColumns, dayEvents, hourHeight, isNote, listDays, miniItems, miniOff, noteKind, toneFor, weekAway, weekEvents, type Look, type MiniDay } from "@/lib/agenda-views";
import { dayName, dayTitle } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import type { NewBlock } from "./block-sheet";
import { ItemRow, RowTime } from "./item-row";
import { countText, isNew, PILL } from "./ui";

/** a altura da tela; menos, se o dia que falta for curto */
const TALL = "max-h-[max(420px,min(calc(100dvh-300px),var(--rest)))] border-t border-line";

type Taps = {
  onEvent: (id: string) => void;
  /** `pro` undefined = o vão não diz de quem é */
  onGap: (gap: TimelineGap, pro: string | null | undefined) => void;
  onSwipe: (dir: 1 | -1) => void;
};
type BoardProps = Taps & { pro: string | null; look: Look; now: StoreNow; draft: NewBlock | null };

const draftIn = (draft: NewBlock | null, column: string): TimelineProps["draft"] => (draft ? { start: draft.start, end: draft.end, title: draft.note, column } : null);

export function DayBoard({ d, pro, look, now, draft, onEvent, onGap, onSwipe }: BoardProps & { d: BoardDay }) {
  const cols = dayColumns(d, pro);
  const events = dayEvents(d, pro, look);
  if (!events.length && !cols.some((c) => c.open.length)) {
    const name = pro && d.open.length ? d.pros.find((p) => p.id === pro)?.name : null;
    return <Quiet>{name ? `${name} não atende neste dia.` : "A loja não abre neste dia."}</Quiet>;
  }
  const team = d.pros.length > 1;
  return (
    <Timeline
      label={`Agenda de ${dayTitle(d.day)}`}
      className={TALL}
      columns={cols.map((c) => ({
        id: c.id,
        day: d.day,
        label: c.label,
        open: c.open,
        note: "Folga",
        head: team && c.pro && !pro ? <ProHead name={c.label} tone={look.tones[c.pro]} /> : undefined,
      }))}
      events={events}
      now={now}
      step={d.step}
      hourPx={hourHeight([d])}
      columnMin={84}
      draft={draft?.day === d.day ? draftIn(draft, cols.find((c) => c.pro === draft.proId)?.id ?? (draft.proId === null ? cols[0].id : "")) : null}
      scrollKey={`${d.day} ${pro}`}
      onEvent={onEvent}
      onGap={(g) => onGap(g, team ? (cols.find((c) => c.id === g.column)?.pro ?? undefined) : null)}
      onSwipe={onSwipe}
    />
  );
}

export function WeekBoard({ days, pro, look, now, draft, onEvent, onGap, onSwipe, onDay, className }: BoardProps & { days: BoardDay[]; onDay: (day: string) => void; className?: string }) {
  if (!days.length) return null;
  const step = days[0].step;
  const team = days[0].pros.length > 1;
  return (
    <Timeline
      label="Agenda da semana"
      className={cn(TALL, className)}
      columns={days.map((d) => {
        const open = dayColumns(d, pro).some((c) => c.open.length) ? d.open : [];
        const away = weekAway(d, pro);
        return {
          id: d.day,
          day: d.day,
          label: [dayTitle(d.day), away.length && `${away.join(" e ")} de folga`].filter(Boolean).join(", "),
          open,
          note: d.open.length ? "Folga" : "Fechado",
          head: (
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] justify-items-center pb-1">
              <DayHead day={d.day} today={now.day} muted={!open.length} />
              {away.length > 0 && <span className="-mt-1 max-w-full truncate px-1 text-[11px] leading-tight text-fg-2">Folga: {away.join(", ")}</span>}
            </span>
          ),
        };
      })}
      events={weekEvents(days, pro, look)}
      now={now}
      step={step}
      hourPx={hourHeight(days)}
      columnMin={72}
      draft={draft && days.some((d) => d.day === draft.day) ? draftIn(draft, draft.day) : null}
      scrollKey={`${days[0].day} ${pro}`}
      onEvent={onEvent}
      onGap={(g) => onGap(g, team ? (pro ?? undefined) : null)}
      onHead={onDay}
      onSwipe={onSwipe}
    />
  );
}

/** o que o leitor de tela diz do dia, e se ele fica apagado */
export function dayInfoOf(minis: Map<string, MiniDay>, pro: string | null, look: Look) {
  return (day: string): DayInfo | undefined => {
    const m = minis.get(day);
    if (!m) return undefined;
    const items = miniItems(m, pro);
    const off = miniOff(m, pro);
    return { muted: Boolean(off), marks: [...new Set(items.map((i) => toneFor(look, i.p)))], label: [off?.toLowerCase(), (items.length > 0 || !off) && countText(items.length).toLowerCase()].filter(Boolean).join(", ") };
  };
}

export function MonthBoard({ minis, day, today, pro, look, onDay, onView }: { minis: Map<string, MiniDay>; day: string; today: string; pro: string | null; look: Look; onDay: (day: string) => void; onView: (day: string) => void }) {
  return (
    <MonthGrid
      label="Mês da agenda"
      size="large"
      header={false}
      value={day}
      view={day}
      today={today}
      {...agendaLimits(today)}
      onPick={onDay}
      onView={onView}
      dayInfo={dayInfoOf(minis, pro, look)}
      className="overflow-hidden px-1.5 pb-2 sm:px-3"
      renderDay={(d) => {
        const m = minis.get(d);
        if (!m) return null;
        const items = miniItems(m, pro);
        const off = miniOff(m, pro);
        if (!items.length) return off && d >= today ? <span className="w-full truncate text-center text-[11px] font-medium leading-none text-fg-2 lg:text-left">{off}</span> : null;
        const tag = (i: (typeof items)[number], n: number) => (
          <span
            key={n}
            data-agenda={toneFor(look, i.p)}
            className={cn("block w-full truncate rounded-[5px] max-lg:text-clip! px-1 text-left text-[11px] font-semibold leading-[16px]", n === 2 && "max-lg:hidden", i.done ? "bg-sunken text-fg-2" : cn("text-(--ag-ink)", i.note ? "agenda-note" : "bg-(--ag-soft)"))}
          >
            <span className="font-medium tabular-nums max-lg:hidden">{i.t} </span>
            {i.n}
          </span>
        );
        return (
          <span aria-hidden className="grid w-full grid-cols-[minmax(0,1fr)] gap-[2px]">
            {items.slice(0, 3).map(tag)}
            {items.length > 2 && <span className="text-[11px] font-medium leading-[14px] text-fg-2 lg:hidden">mais {items.length - 2}</span>}
            {items.length > 3 && <span className="px-1 text-left text-[11.5px] font-medium leading-[15px] text-fg-2 max-lg:hidden">mais {items.length - 3}</span>}
          </span>
        );
      }}
    />
  );
}

export function ListBoard({ days, pro, look, today, files, onEvent, onRelease, onDay }: { days: BoardDay[]; pro: string | null; look: Look; today: string; /** loja com fichas: o toque abre a folha, e não o pedido */ files: boolean; onEvent: (id: string) => void; onRelease: (b: AgendaBlock) => void; onDay: (day: string) => void }) {
  const list = listDays(days, pro);
  const pros = days[0]?.pros ?? [];
  if (!list.length) return <Quiet>Nada marcado nesses dias.</Quiet>;
  return (
    <div className="pb-1">
      {list.map((g) => (
        <section key={g.day} aria-labelledby={`dia-${g.day}`} className="border-t border-line">
          <h3 id={`dia-${g.day}`} className="flex items-baseline gap-2 bg-sunken/55 px-4 py-2 text-[13.5px] font-semibold text-ink sm:px-5">
            <button type="button" onClick={() => onDay(g.day)} className="hit-y relative min-w-0 truncate rounded-[8px] text-left hover:underline">
              {dayName(g.day, today)}
              {dayName(g.day, today) !== dayTitle(g.day) && <span className="font-normal text-fg-2">, {dayTitle(g.day).toLowerCase()}</span>}
            </button>
            {g.count > 0 && (
              <span className="ml-auto shrink-0 text-[12.5px] font-medium tabular-nums text-fg-2">
                {g.count} <span className="sr-only">{g.count === 1 ? "marcado" : "marcados"}</span>
              </span>
            )}
          </h3>
          <ul className="divide-y divide-line">
            {g.rows.map((r) =>
              r.item ? (
                <ItemRow key={r.item.id} i={r.item} now={look.now} tz={look.tz} tone={toneFor(look, r.item.proId)} showPro={pros.length > 1 && !pro} onOpen={files ? () => onEvent(r.item.id) : undefined} />
              ) : isNote(r.block) ? (
                <li key={r.block.id}>
                  <button type="button" onClick={() => onEvent(r.block.id)} aria-label={`${noteKind(r.block)}: ${blockText(r.block, pros)}`} className="group flex w-full items-start gap-2.5 px-4 py-3.5 text-left transition-colors hover:bg-hover active:bg-hover sm:px-5">
                    <RowTime time={fromMinutes(r.block.start)} minutes={r.block.end - r.block.start} tone={toneFor(look, r.block.proId)} />
                    <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
                      <b className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{r.block.note}</b>
                      <span className="truncate text-[13px] leading-snug text-fg-2">{[noteKind(r.block), blockWho(r.block, pros)].filter(Boolean).join(" · ")}</span>
                    </span>
                    <ChevronRight className="mt-0.5 size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </button>
                </li>
              ) : (
                <li key={r.block.id} className="flex min-h-14 items-center gap-2.5 px-4 py-2.5 sm:px-5">
                  <span className="grid w-[65px] shrink-0">
                    <Lock className="size-[18px] text-fg-3" aria-hidden />
                  </span>
                  <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
                    <b className="truncate text-[14.5px] font-semibold text-ink">{r.block.note || "Bloqueado"}</b>
                    <span className="text-[12.5px] leading-snug text-fg-2">{[r.block.day !== r.block.endDay && blockDays(r.block), blockHours(r.block), blockWho(r.block, pros)].filter(Boolean).join(" · ")}</span>
                  </span>
                  {r.block.endDay >= today && (
                    <button type="button" disabled={isNew(r.block)} onClick={() => onRelease(r.block)} aria-label={`Liberar: ${blockText(r.block, pros)}`} className={PILL}>
                      Liberar
                    </button>
                  )}
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

const Quiet = ({ children }: { children: string }) => (
  <p className="grid justify-items-center gap-3 border-t border-line px-6 py-14 text-center text-[14.5px] leading-snug text-fg-2">
    <CalendarDays aria-hidden className="size-7 text-fg-3" strokeWidth={1.8} />
    {children}
  </p>
);
