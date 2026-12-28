"use client";

import Link from "next/link";
import { BellRing, CalendarClock, ClipboardList, Lock, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { ProAvatar } from "@/components/agenda/pro-avatar";
import { buttonClass } from "@/components/ui/button";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { blockDays, blockHours, blockText, blockWho, conflictText, itemState, needsRemind, type AgendaBlock } from "@/lib/agenda-board";
import type { AgendaTone } from "@/lib/agenda-colors";
import { fromMinutes, toMinutes, type Professional } from "@/lib/booking";
import { isNote, noteKind } from "@/lib/agenda-views";
import { dayTitle, spanText } from "@/lib/calendar-grid";
import { orderPanelUrl } from "@/lib/order-details";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { CourierSheet } from "../courier/sheet";
import { STATE_TONE, WhatsLink } from "./item-row";
import { ddmm } from "./ui";

const Row = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <li className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-[15px] leading-snug text-ink [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-fg-3">
    {icon}
    <span className="min-w-0 break-words">{children}</span>
  </li>
);
const CARD = "divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float";

/** Toque num atendimento: quem é, o quê, quando, com quem, o lembrete e o pedido */
export function ItemSheet({ i, now, tz, tone, onClose }: { i: AgendaItem; now: Date; tz: StoreZone; tone: AgendaTone; onClose: () => void }) {
  const state = itemState(i, now, tz);
  const start = toMinutes(i.time);
  return (
    <CourierSheet
      title={i.name}
      text={i.kind === "trial" ? "Aula experimental" : i.kind === "lesson" ? "Aula" : i.number ? `Pedido nº ${i.number}` : undefined}
      onClose={onClose}
      footer={
        i.orderId ? (
          <Link href={orderPanelUrl(i.orderId)} className={buttonClass("ink", "lg", "w-full")}>
            Abrir pedido
          </Link>
        ) : undefined
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-3">
        <span className={cn("rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold leading-none", STATE_TONE[state.tone])}>{state.text}</span>
        <ul className={cn(CARD, "w-full")}>
          <Row icon={<CalendarClock aria-hidden />}>
            {dayTitle(i.day)}
            <span className="block text-[13.5px] tabular-nums text-fg-2">
              {i.time} às {fromMinutes((start + i.minutes) % 1440)} · {spanText(i.minutes)}
            </span>
          </Row>
          {i.services && <Row icon={<ClipboardList aria-hidden />}>{i.services}</Row>}
          {i.proName && <Row icon={<ProAvatar name={i.proName} tone={tone} size="sm" className="-mx-[3px]" />}>{i.proName}</Row>}
          {i.reminded && <Row icon={<BellRing aria-hidden />}>Lembrete enviado</Row>}
        </ul>
        {needsRemind(i, now, tz) && (
          <WhatsLink phone={i.phone} text={i.remindText} label={`Lembrar ${i.name} no WhatsApp`}>
            Lembrar no WhatsApp
          </WhatsLink>
        )}
      </div>
    </CourierSheet>
  );
}

/** Toque num bloqueio: o tamanho dele inteiro, antes de liberar. No compromisso anotado, mudar ou apagar */
export function BlockInfo({ b, pros, filtered, onClose, onRelease, onEdit }: { b: AgendaBlock; pros: Professional[]; filtered: boolean; onClose: () => void; onRelease: () => void; onEdit?: () => void }) {
  const note = isNote(b);
  const who = blockWho(b, pros);
  const long = b.day !== b.endDay;
  const wide = filtered && b.proId === null;
  return (
    <CourierSheet
      title={b.note || "Horário bloqueado"}
      text={b.fixed ? `${noteKind(b)}. O horário já fica fechado para os clientes.` : note ? (wide ? "Vale para todas as pessoas da agenda." : undefined) : long ? "Liberar tira o período inteiro, não só este dia." : wide ? "Vale para todas as pessoas: liberar abre a agenda de todas." : "Ninguém consegue marcar nesta hora."}
      onClose={onClose}
      footer={
        b.fixed ? (
          <Link href={b.fixed.href} className={buttonClass("ink", "lg", "w-full")}>
            {b.fixed.kind === "class" ? "Abrir a turma" : "Mudar o horário fixo"}
          </Link>
        ) : (
        <>
          {note && onEdit && (
            <button type="button" onClick={onEdit} className={buttonClass("ink", "lg", "w-full")}>
              Mudar
            </button>
          )}
          <button type="button" onClick={onRelease} className={note && onEdit ? buttonClass("ghost", "md", "w-full") : buttonClass("ink", "lg", "w-full")}>
            {note ? "Apagar compromisso" : long ? "Liberar o período" : "Liberar o horário"}
          </button>
        </>
        )
      }
    >
      <ul className={CARD}>
        <Row icon={note ? <CalendarClock aria-hidden /> : <Lock aria-hidden />}>
          {long ? <span className="first-letter:uppercase inline-block">{blockDays(b)}</span> : dayTitle(b.day)}
          <span className="block text-[13.5px] tabular-nums text-fg-2 first-letter:uppercase">{blockHours(b)}</span>
        </Row>
        {who && (
          <Row icon={<UserRound aria-hidden />}>
            <span className="inline-block first-letter:uppercase">{who}</span>
          </Row>
        )}
      </ul>
    </CourierSheet>
  );
}

/** Pergunta antes de liberar mais de um bloqueio ou um período grande */
export function AskSheet({ title, blocks, pros, onClose, onYes }: { title: string; blocks: AgendaBlock[]; pros: Professional[]; onClose: () => void; onYes: () => void }) {
  return (
    <CourierSheet
      title={title}
      text={blocks.length === 1 ? "Isto é o que volta a ficar livre:" : "Estes bloqueios saem inteiros:"}
      onClose={onClose}
      footer={
        <button type="button" className={buttonClass("ink", "lg", "w-full")} onClick={onYes}>
          Liberar
        </button>
      }
    >
      <ul className="grid gap-2">
        {blocks.map((b) => (
          <li key={b.id} className="flex items-center gap-3 rounded-[16px] bg-card px-4 py-3 text-[14.5px] leading-snug text-ink shadow-float">
            <Lock className="size-4 shrink-0 text-fg-3" aria-hidden /> <span className="min-w-0">{blockText(b, pros)}</span>
          </li>
        ))}
      </ul>
    </CourierSheet>
  );
}

/** Quem já estava marcado em cima do bloqueio: continua valendo, e a loja conversa com cada pessoa */
export function ConflictSheet({ items, storeName, now, tz, onClose, onUndo }: { items: AgendaItem[]; storeName: string; now: Date; tz: StoreZone; onClose: () => void; onUndo: () => void }) {
  return (
    <CourierSheet
      title={items.length === 1 ? "Já tem 1 pessoa marcada" : `Já tem ${items.length} pessoas marcadas`}
      text="O horário foi bloqueado, mas ninguém foi cancelado. Combine com cada pessoa."
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonClass("ink", "lg", "w-full")}>
            Entendi
          </button>
          <button type="button" onClick={onUndo} className={buttonClass("ghost", "md", "w-full")}>
            Desfazer o bloqueio
          </button>
        </>
      }
    >
      <ul className={CARD}>
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-4 py-3">
            <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
              <b className="truncate text-[15px] font-semibold text-ink">{i.name}</b>
              <span className="truncate text-[13px] text-fg-2">
                {`${ddmm(i.day)}, `}
                {i.time} · {i.services}
              </span>
            </span>
            <WhatsLink phone={i.phone} text={conflictText(i, storeName, now, tz)} label={`Falar com ${i.name} no WhatsApp`}>
              Falar
            </WhatsLink>
          </li>
        ))}
      </ul>
    </CourierSheet>
  );
}
