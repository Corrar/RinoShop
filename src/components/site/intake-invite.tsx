"use client";

import { useState, useTransition } from "react";
import { ChevronRight, ClipboardList, Loader2 } from "lucide-react";
import { fillMyIntake } from "@/app/(site)/pedido/[id]/actions";
import { runAction } from "@/lib/safe-action";

/** A pessoa adianta a própria ficha. O link nasce no toque: antes dele, nada fica valendo */
export function IntakeInvite({ orderId, token }: { orderId: string; token: string | null }) {
  const [pending, start] = useTransition();
  // o botão continua ocupado enquanto a outra página abre
  const [going, setGoing] = useState(false);
  const busy = pending || going;
  const open = () =>
    start(async () => {
      const r = await runAction(() => fillMyIntake(orderId, token));
      if (!r?.ok) return;
      setGoing(true);
      window.location.assign(r.path);
    });
  return (
    <button type="button" onClick={open} disabled={busy} className="press flex min-h-14 w-full items-center gap-3 rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 text-left shadow-float">
      <ClipboardList className="size-5 shrink-0 text-ink" aria-hidden />
      <span className="min-w-0 flex-1 text-[13px] leading-snug text-fg-2">
        <b className="block text-[14.5px] font-semibold text-ink">Adiante seu atendimento</b>
        Responda em 1 minuto
      </span>
      {busy ? <Loader2 className="size-4 shrink-0 animate-spin text-fg-3 motion-reduce:animate-none" aria-hidden /> : <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />}
    </button>
  );
}
