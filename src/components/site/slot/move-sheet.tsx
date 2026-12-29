"use client";

import { useState } from "react";
import { moveMyOrder } from "@/app/(site)/pedido/[id]/actions";
import { TimeSlotPicker } from "@/components/site/cart/time-slot-picker";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";
import { buttonClass } from "@/components/ui/button";
import { slotDay } from "@/lib/preferred-slot";
import { reportActionFailure } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { SlotSheet } from "./slot-sheet";
import { useMoveTimes } from "./use-move-times";
import { openDay, slotLine } from "./view";

export type MoveSheetProps = {
  open: boolean;
  onClose: () => void;
  orderId: string;
  token: string | null;
  /** o horário de agora */
  slot: string;
  minutes?: number | null;
  professional?: string | null;
  tz: StoreZone;
  now: Date;
  /** a loja já tinha confirmado: na que confirma um por um, a troca volta a esperar */
  confirmed: boolean;
  movesLeft: number;
  /** conversa com a loja, para quando não der mais por aqui */
  wa: string | null;
  onMoved: () => void;
  /** o servidor recusou: o pedido na tela pode ter mudado */
  onStale: () => void;
};

/** Remarcar: escolher outro dia e horário livres. O conteúdo só existe com a folha aberta, então cada abertura começa do zero */
export function MoveSheet(p: MoveSheetProps) {
  const [busy, setBusy] = useState(false);
  return (
    <SlotSheet open={p.open} onClose={p.onClose} busy={busy} title="Remarcar horário" wide>
      <MoveForm {...p} busy={busy} setBusy={setBusy} />
    </SlotSheet>
  );
}

function MoveForm({ onClose, orderId, token, slot, minutes, professional, tz, now, confirmed, movesLeft, wa, onMoved, onStale, busy, setBusy }: MoveSheetProps & { busy: boolean; setBusy: (b: boolean) => void }) {
  const times = useMoveTimes(orderId, token, professional);
  const [pick, setPick] = useState<{ day: string | null; time: string | null }>({ day: null, time: null });
  const [error, setError] = useState<string | null>(null);
  const day = openDay(times.days, pick.day, slot);
  const time = day === pick.day && times.days?.find((d) => d.day === day)?.times.includes(pick.time ?? "") ? pick.time : null;
  const chosen = day && time ? `${day}|${time}` : null;
  const say = (raw: string, who?: string | null) => slotLine(raw, { now, tz, minutes, professional: who });
  const newPro = times.pros.find((x) => x.id === times.pro)?.name;

  async function confirmMove() {
    if (!chosen || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await moveMyOrder(orderId, token, chosen, times.pro);
      if (r.ok) {
        toast.success(r.message);
        onMoved();
        return;
      }
      // alguém marcou antes, ou a loja mudou algo: horários de agora
      setError(r.message);
      setPick({ day, time: null });
      times.reload();
      onStale();
    } catch (e) {
      reportActionFailure(e);
    } finally {
      setBusy(false);
    }
  }

  if (times.blocked)
    return (
      <div className="grid gap-4 px-4 pb-5">
        <p role="alert" className="text-[14px] leading-snug text-fg">
          {times.blocked}
        </p>
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "lg", "w-full")}>
            <WhatsAppIcon className="size-[18px]" /> Falar com a loja
          </a>
        ) : (
          <button type="button" onClick={onClose} className={buttonClass("ink", "lg", "w-full")}>
            Fechar
          </button>
        )}
      </div>
    );

  return (
    <>
      <p className="-mt-5 shrink-0 px-4 pb-3 pr-16 text-[13px] leading-snug text-fg-2 sm:text-[13.5px]">{movesLeft === 1 ? "É a última troca que dá para fazer por aqui." : "Escolha outro dia e horário."}{times.dealOnly && " Só aparecem os horários em que a promoção deste pedido vale. Para outro dia, fale com a loja."}</p>
      {/* scroll-pb: a barra do pé cobre os horários; o foco do teclado e a rolagem até eles param acima dela */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 scroll-pb-[170px] lg:scroll-pb-[110px]">
        <div inert={busy} className={cn("min-h-[190px] flex-[1_0_auto] pt-1 transition-opacity duration-150", busy && "opacity-50")}>
          <TimeSlotPicker
            pros={times.pros}
            pro={times.pro}
            onPro={(id) => {
              setError(null);
              times.setPro(id);
            }}
            days={times.days}
            day={day}
            onDay={(d) => setPick({ day: d, time: null })}
            time={time}
            onTime={(t, d) => {
              setError(null);
              setPick({ day: d, time: t });
            }}
            today={slotDay(now, 0, tz)}
            busy={times.loading}
            failed={times.failed}
            onRetry={times.reload}
            full={
              <>
                <p>{times.dealOnly ? "Não há outro horário livre em que a promoção deste pedido vale." : "Não há outro horário livre nos próximos dias."}</p>
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "md")}>
                    <WhatsAppIcon className="size-4" /> Falar com a loja
                  </a>
                )}
              </>
            }
          />
        </div>
        {/* fica no pé enquanto os horários correm por baixo do vidro; sem hora escolhida, só diz o horário de agora */}
        <div className="sticky bottom-0 z-10 -mx-1 pb-3 pt-4 sm:pb-4">
          <div className={cn("glass grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] p-3", chosen && "lg:grid-cols-[minmax(0,1fr)_260px] lg:items-center")}>
            {error && (
              <p role="alert" className="rounded-[14px] bg-coral-soft px-3 py-2 text-[13px] font-medium leading-snug text-coral-deep lg:col-span-full">
                {error}
              </p>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 gap-y-0.5 px-1 text-[13.5px] leading-snug tabular-nums" aria-live="polite">
                <dt className="text-fg-2">{chosen ? "De" : "Agora"}</dt>
                <dd className={chosen ? "text-fg-2" : "font-semibold text-ink"}>{say(slot, professional)}</dd>
                {chosen && (
                  <>
                    <dt className="text-fg-2">Para</dt>
                    <dd className="font-semibold text-ink">{say(chosen, newPro)}</dd>
                  </>
                )}
              </dl>
              {chosen && confirmed && !times.auto && <p className="px-1 text-[12.5px] leading-snug text-fg-2">A loja vai confirmar o novo horário.</p>}
            </div>
            {chosen && (
              <button type="button" onClick={confirmMove} disabled={busy || times.loading} className={buttonClass("ink", "lg", "w-full")}>
                {busy ? "Trocando…" : "Confirmar novo horário"}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
