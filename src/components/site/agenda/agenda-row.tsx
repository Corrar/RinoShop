"use client";

import Link from "next/link";
import { CalendarPlus, RotateCcw } from "lucide-react";
import type { AgendaTone } from "@/lib/agenda-colors";
import { dayName, spanText } from "@/lib/calendar-grid";
import { againHref, hoursText, isOver, orderHref, soonText, stateOf, type ItemNote, type MyAgendaItem } from "@/lib/my-agenda";
import { SLOT_PERIODS, slotDay } from "@/lib/preferred-slot";
import { cn } from "@/lib/utils";

const NOTE: Record<ItemNote["tone"], string> = { wait: "bg-amber-soft text-amber-deep", ok: "bg-mint-soft text-mint", quiet: "bg-sunken text-fg-2" };

/** A situação do horário: "A confirmar", "Concluído" ou, chegando a hora, "em 45 min" */
export function Note({ item, now, className }: { item: MyAgendaItem; now: Date; className?: string }) {
  const state = stateOf(item, now);
  const soon = item.status === "NEW" ? null : soonText(item, now);
  if (!state && !soon) return null;
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold", soon ? NOTE.ok : NOTE[state!.tone], className)}>
      {soon && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {soon ?? state!.text}
    </span>
  );
}

export type RowProps = {
  item: MyAgendaItem;
  tone: AgendaTone;
  token: string | null;
  now: Date;
  /** com a data no lugar da duração, onde a lista não separa os dias */
  dated?: boolean;
  onAdd: (item: MyAgendaItem) => void;
};

/** Um horário na lista: a hora, a cor da loja e o que é. A linha abre o pedido; os botões ficam por cima */
export function AgendaRow({ item: i, tone, token, now, dated, onAdd }: RowProps) {
  const over = isOver(i, now);
  const again = over ? againHref(i, token === null) : null;
  const day = dayName(i.day, slotDay(now, 0, i.tz));
  const period = SLOT_PERIODS.find((p) => p.id === i.period);
  return (
    <li data-agenda={tone} className="relative flex gap-3 px-3.5 py-3 transition-colors hover:bg-sunken/50 sm:px-5 sm:py-3.5">
      <Link href={orderHref(i, token)} className="absolute inset-0 focus-visible:-outline-offset-[3px]" aria-label={[`${day}, ${hoursText(i)}`, i.store.name, i.services, i.professional && `com ${i.professional}`, stateOf(i, now)?.text].filter(Boolean).join(", ")} />
      <span aria-hidden className="pointer-events-none relative grid w-[44px] shrink-0 content-start text-right leading-tight tabular-nums">
        <b className={cn("text-[14px] font-semibold", over ? "text-fg-2" : "text-ink")}>{i.time ?? (i.period === "ANY" ? "Dia" : period?.label)}</b>
        <span className="mt-0.5 text-[12px] text-fg-2">{dated ? `${i.day.slice(8, 10)}/${i.day.slice(5, 7)}` : i.minutes ? spanText(i.minutes) : ""}</span>
      </span>
      <span aria-hidden className={cn("pointer-events-none relative w-1 shrink-0 self-stretch rounded-full bg-(--ag)", over && "opacity-45")} />
      <div className="pointer-events-none relative grid min-w-0 flex-1 content-start justify-items-start leading-tight">
        <p className={cn("max-w-full truncate text-[14.5px] font-semibold sm:text-[15.5px]", over ? "text-fg-2" : "text-ink")}>{i.store.name}</p>
        <p className="mt-0.5 line-clamp-2 max-w-full text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
          {i.services}
          {i.professional && <> · com {i.professional}</>}
        </p>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-2.5 empty:hidden [&>*]:mt-2">
          <Note item={i} now={now} />
          {again && (
            <Link href={again} aria-label={`Marcar de novo em ${i.store.name}`} className="hit press pointer-events-auto relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3 text-[12.5px] font-semibold text-on-ink">
              <RotateCcw aria-hidden className="size-3.5" strokeWidth={2.6} /> Marcar de novo
            </Link>
          )}
        </span>
      </div>
      {/* aula: o arquivo e o link do Google ainda são só de pedido */}
      {!over && i.time && !i.enrollmentId && (
        <button type="button" onClick={() => onAdd(i)} aria-label={`Pôr na minha agenda: ${i.services}, ${day}`} className="hit press relative -mr-1 grid size-9 shrink-0 place-items-center self-center rounded-full bg-sunken text-ink hover:bg-raised">
          <CalendarPlus aria-hidden className="size-[17px]" />
        </button>
      )}
    </li>
  );
}
