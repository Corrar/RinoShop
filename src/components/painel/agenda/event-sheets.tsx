"use client";

import Link from "next/link";
import { BellRing, CalendarClock, ClipboardList, Lock, Plus, UserRound } from "lucide-react";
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
import { slotDay, slotPassed } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { CourierSheet } from "../courier/sheet";
import { STATE_TONE, WhatsLink } from "./item-row";
import { ddmm, PILL } from "./ui";
import type { People } from "./visit-sheet";

const Row = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <li className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-[15px] leading-snug text-ink [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-fg-3">
    {icon}
    <span className="min-w-0 break-words">{children}</span>
  </li>
);
const CARD = "divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float";

/** O que a loja com fichas faz com a consulta aberta */
export type VisitActs = {
  onMove: () => void;
  onStatus: (to: "DONE" | "MISSED" | "CANCELLED") => void;
  /** outra consulta para a mesma pessoa */
  onAgain: () => void;
  /** a consulta do app é desta pessoa; null = não é a da ficha ligada */
  onLink: (client: { id: string; name: string } | null) => void;
};

/** Toque num atendimento: quem é, o quê, quando, com quem, o lembrete e o pedido. `people`: a loja tem fichas (null = não tem) */
export function ItemSheet({ i, now, tz, tone, people, onClose, onMove, onStatus, onAgain, onLink }: { i: AgendaItem; now: Date; tz: StoreZone; tone: AgendaTone; people: People | null; onClose: () => void } & VisitActs) {
  const state = itemState(i, now, tz);
  const start = toMinutes(i.time);
  const visit = i.kind === "visit";
  const booked = visit && i.status === "BOOKED";
  const began = slotPassed({ day: i.day, time: i.time }, now, tz);
  const file = people && i.clientId ? `/painel/pacientes/${i.clientId}` : null;
  // pedido ainda sem resposta, consulta que faltou e a de outro dia que ainda vem não têm o que avaliar
  const assess = file && !["NEW", "MISSED"].includes(i.status) && i.day <= slotDay(now, 0, tz) ? `${file}/avaliar?${visit ? "visita" : "pedido"}=${i.id}` : null;
  const guess = people && i.kind === "order" && !i.clientId ? (people.matches[i.id] ?? []) : null;
  return (
    <CourierSheet
      title={i.name}
      text={i.kind === "trial" ? "Aula experimental" : i.kind === "lesson" ? "Aula" : i.number ? `Pedido nº ${i.number}` : undefined}
      onClose={onClose}
      footer={
        file || i.orderId ? (
          <>
            {assess && (
              <Link href={assess} className={buttonClass("ink", "lg", "w-full")}>
                Avaliar
              </Link>
            )}
            {file && (
              <Link href={file} className={buttonClass(assess ? "secondary" : "ink", "lg", "w-full")}>
                Abrir ficha
              </Link>
            )}
            {i.orderId && (
              <Link href={orderPanelUrl(i.orderId)} className={file ? buttonClass("ghost", "md", "h-11! w-full") : buttonClass("ink", "lg", "w-full")}>
                Abrir pedido
              </Link>
            )}
          </>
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
        {people && visit && (
          <div className="flex flex-wrap gap-2">
            {booked && began && (
              <>
                <button type="button" onClick={() => onStatus("DONE")} className={PILL}>
                  Concluir
                </button>
                <button type="button" onClick={() => onStatus("MISSED")} className={PILL}>
                  Faltou
                </button>
              </>
            )}
            <button type="button" onClick={booked ? onMove : onAgain} className={PILL}>
              {booked ? "Remarcar" : "Marcar de novo"}
            </button>
            {booked && (
              <button type="button" onClick={() => onStatus("CANCELLED")} className={PILL}>
                Cancelar
              </button>
            )}
          </div>
        )}
        {file && i.kind === "order" && (
          <div className="flex flex-wrap gap-2">
            {began && ["ACCEPTED", "READY"].includes(i.status) && (
              <button type="button" onClick={() => onStatus("MISSED")} className={PILL}>
                Faltou
              </button>
            )}
            <button type="button" onClick={() => onLink(null)} className={PILL}>
              Não é esta pessoa
            </button>
          </div>
        )}
        {guess && (
          <div className="flex w-full flex-wrap gap-2">
            {guess.map((c) => (
              <button key={c.id} type="button" onClick={() => onLink(c)} className={cn(PILL, "max-w-full")}>
                <span className="truncate">É {c.name}?</span>
              </button>
            ))}
            <Link href={`/painel/pacientes/novo?pedido=${i.id}`} className={PILL}>
              <Plus aria-hidden /> Criar ficha
            </Link>
          </div>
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
                {i.part ?? i.time} · {i.services}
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
