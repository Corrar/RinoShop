"use client";

import { useTransition } from "react";
import { Check, Loader2, Store } from "lucide-react";
import { arrivedAtStoreAction } from "@/app/motoboy/offer-actions";
import { runAction } from "@/lib/safe-action";
import type { Delivery } from "@/lib/staff";

const said = "mt-2 flex min-h-11 items-center gap-2 px-1 text-[14px] font-semibold leading-snug text-mint-deep";

/** Na coleta: a loja avisou que está pronto, e "Cheguei na loja". Pedido de antes do aceite (sem `ask`) não mostra nada */
export function PickupStatus({ d, onChanged, button = true }: { d: Delivery; onChanged: () => Promise<void>; /** navegando, o botão já está fixo embaixo */ button?: boolean }) {
  const [busy, start] = useTransition();
  if (!d.ask || d.status !== "ACCEPTED") return null;
  return (
    <>
      {d.ask.packed && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-[14px] bg-mint-soft px-3 py-2.5 text-[14.5px] font-semibold leading-snug text-mint-deep">
          <Check className="size-[18px] shrink-0" aria-hidden /> Pronto para buscar
        </p>
      )}
      {d.ask.arrived ? (
        <p role="status" className={said}>
          <Check className="size-[18px] shrink-0" aria-hidden /> A loja sabe que você chegou
        </p>
      ) : (
        button && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              start(async () => {
                await runAction(() => arrivedAtStoreAction(d.id));
                await onChanged();
              })
            }
            className="press mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-sunken px-4 py-2 text-[14px] font-semibold text-ink transition-colors hover:bg-raised disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-[17px] animate-spin" aria-hidden /> : <Store className="size-[17px]" aria-hidden />} Cheguei na loja
          </button>
        )
      )}
    </>
  );
}
