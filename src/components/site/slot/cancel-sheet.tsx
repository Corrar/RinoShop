"use client";

import { useState } from "react";
import { cancelMyOrder } from "@/app/(site)/pedido/[id]/actions";
import { buttonClass } from "@/components/ui/button";
import { runAction } from "@/lib/safe-action";
import { SlotSheet } from "./slot-sheet";

/** Cancelar o horário: diz o que acontece e oferece remarcar antes, se ainda der */
export function CancelSheet({
  open,
  onClose,
  orderId,
  token,
  when,
  onMove,
  onCancelled,
  onStale,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  token: string | null;
  /** "amanhã, às 09:30 · com Ana" */
  when: string;
  /** null = não dá para remarcar */
  onMove: (() => void) | null;
  onCancelled: () => void;
  onStale: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function cancel() {
    if (busy) return;
    setBusy(true);
    // runAction mostra o aviso (sucesso ou erro) e nunca joga a tela no erro
    const r = await runAction(() => cancelMyOrder(orderId, token));
    setBusy(false);
    if (!r) return;
    onClose();
    if (r.ok) onCancelled();
    else onStale();
  }

  return (
    <SlotSheet open={open} onClose={onClose} busy={busy} title="Cancelar este horário?" text={when.charAt(0).toUpperCase() + when.slice(1)}>
      <div className="grid gap-4 overflow-y-auto px-4 pb-4 sm:pb-5">
        <p className="text-[14px] leading-snug text-fg">
          O pedido é cancelado e o horário fica livre para outra pessoa.
          {onMove && " Se só o dia não serve, você pode remarcar."}
        </p>
        <div className="grid gap-2">
          <button type="button" onClick={cancel} disabled={busy} className={buttonClass("primary", "lg", "w-full")}>
            {busy ? "Cancelando…" : "Cancelar horário"}
          </button>
          <div className="flex gap-2">
            {onMove && (
              <button type="button" onClick={onMove} disabled={busy} className={buttonClass("secondary", "lg", "flex-1 !px-3")}>
                Remarcar
              </button>
            )}
            <button type="button" onClick={onClose} disabled={busy} className={buttonClass("secondary", "lg", "flex-1 !px-3")}>
              Manter horário
            </button>
          </div>
        </div>
      </div>
    </SlotSheet>
  );
}
