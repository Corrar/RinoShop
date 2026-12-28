"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { slotText } from "@/lib/preferred-slot";
import type { SlotChange } from "@/lib/slot-change";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { CancelSheet } from "./cancel-sheet";
import { MoveSheet } from "./move-sheet";
import type { SlotView } from "./view";

const action = "hit relative press inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold";

export type SlotCardProps = {
  orderId: string;
  token: string | null;
  /** "AAAA-MM-DD|HH:MM" */
  slot: string;
  /** quanto o atendimento leva: a hora em que termina, ao remarcar */
  minutes?: number | null;
  /** o que dizer e o que dá para fazer (slotView) */
  view: SlotView;
  professional?: string | null;
  /** serviços do pedido, numa linha */
  services: string;
  status: string;
  /** como o pedido está, já escrito ("Confirmado", "Pronto para atender") */
  statusLabel: string;
  change?: SlotChange | null;
  tz: StoreZone;
  now: Date;
  /** conversa com a loja (null = sem WhatsApp, ou o botão já está em destaque embaixo) */
  wa: string | null;
  /** cópia guardada, sem internet: mostra o horário, sem botões */
  readOnly?: boolean;
  /** remarcou: a tela busca o horário novo */
  onMoved: () => void;
  onCancelled: () => void;
  onStale: () => void;
};

/** O horário marcado, no alto do pedido: quando, o quê, com quem, e o que ainda dá para mudar */
export function SlotCard({ orderId, token, slot, minutes, view: v, professional, services, status, statusLabel, change, tz, now, wa, readOnly = false, onMoved, onCancelled, onStale }: SlotCardProps) {
  const [sheet, setSheet] = useState<"move" | "cancel" | null>(null);
  const close = () => setSheet(null);
  const waiting = status === "NEW";
  const showWa = v.contact && wa;
  return (
    <section aria-label="Seu horário" className="rounded-[20px] bg-card p-3.5 shadow-float sm:rounded-[22px] sm:p-5">
      <div className="flex items-start gap-3.5 sm:gap-4">
        <span aria-hidden className="grid w-[54px] shrink-0 overflow-hidden rounded-[14px] bg-sunken text-center sm:w-[60px]">
          <span className="bg-coral py-[3px] text-[11px] font-semibold uppercase leading-4 tracking-[.06em] text-white">{v.month}</span>
          <span className="py-1.5 text-[24px] font-semibold leading-7 tracking-[-0.03em] tabular-nums text-ink sm:text-[26px]">{v.day}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p role="status" className={cn("flex items-center gap-1.5 text-[12.5px] font-semibold sm:text-[13px]", waiting ? "text-amber-deep" : "text-mint")}>
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", waiting ? "bg-amber" : "bg-mint")} />
            {waiting ? "Esperando a loja confirmar" : statusLabel}
          </p>
          <h2 className="mt-0.5 text-[18px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[20px]">
            {v.title}
            <span className="block tabular-nums">{v.hours}</span>
          </h2>
          <div className="mt-1 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere] sm:text-[13.5px]">
            {services && <p>{services}</p>}
            {professional && (
              <p>
                Com <b className="font-medium text-ink">{professional}</b>
              </p>
            )}
          </div>
        </div>
      </div>
      {!readOnly && v.note && <p className="mt-3 border-t border-line pt-3 text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">{v.note}</p>}
      {!readOnly && (v.canMove || v.canCancel || showWa) && (
        <div className={cn("flex flex-wrap gap-2", v.note ? "mt-2.5" : "mt-3 border-t border-line pt-3")}>
          {v.canMove && (
            <button type="button" onClick={() => setSheet("move")} className={cn(action, "flex-1 bg-ink text-on-ink hover:bg-ink/90 sm:flex-none sm:px-5")}>
              <CalendarClock className="size-4" /> Remarcar
            </button>
          )}
          {showWa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(action, "flex-1 whitespace-nowrap bg-sunken text-ink hover:bg-raised sm:flex-none")}>
              <WhatsAppIcon className="size-4 text-[#25D366]" /> Falar com a loja
            </a>
          )}
          {v.canCancel && (
            <button type="button" onClick={() => setSheet("cancel")} className={cn(action, "flex-1 whitespace-nowrap text-coral hover:bg-coral-soft sm:flex-none", !v.canMove && !showWa && "bg-sunken")}>
              Cancelar horário
            </button>
          )}
        </div>
      )}
      <MoveSheet
        open={sheet === "move"}
        onClose={close}
        orderId={orderId}
        token={token}
        slot={slot}
        minutes={minutes}
        professional={professional}
        tz={tz}
        now={now}
        confirmed={status === "ACCEPTED"}
        movesLeft={change?.movesLeft ?? 0}
        wa={wa}
        onMoved={() => {
          close();
          onMoved();
        }}
        onStale={onStale}
      />
      <CancelSheet
        open={sheet === "cancel"}
        onClose={close}
        orderId={orderId}
        token={token}
        when={slotText(slot, now, { tz, professional })}
        onMove={v.canMove ? () => setSheet("move") : null}
        onCancelled={onCancelled}
        onStale={onStale}
      />
    </section>
  );
}
