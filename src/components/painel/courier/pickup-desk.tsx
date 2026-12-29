"use client";

import { useState } from "react";
import { Check, Loader2, PackageCheck } from "lucide-react";
import type { BoardOrder } from "@/lib/orders";

/** "João chegou para buscar", só antes de sair */
export const arrivedText = (o: Pick<BoardOrder, "status" | "offer" | "courier">) => (o.status === "ACCEPTED" && o.offer?.arrived && o.courier && !o.courier.access ? `${o.courier.name} chegou para buscar` : null);

/** No pedido aberto: avisar quem entrega que já pode buscar */
export function PickupDesk({ o, onPacked }: { o: BoardOrder; onPacked: (o: BoardOrder, packed: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  if (o.status !== "ACCEPTED" || !o.offer || !o.courier || o.courier.access) return null;
  const here = arrivedText(o);
  const send = async (packed: boolean) => {
    setBusy(true);
    try {
      await onPacked(o, packed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 grid gap-2">
      {here && <p role="status" className="rounded-[14px] bg-mint-soft px-3 py-2.5 text-[14px] font-semibold leading-snug text-mint-deep">{here}</p>}
      {o.offer.packed ? (
        <p role="status" className="flex flex-wrap items-center gap-x-2 text-[13.5px] font-medium leading-snug text-ink">
          <Check className="size-4 shrink-0 text-mint" aria-hidden /> <span className="min-w-0">{o.courier.name} sabe que está pronto.</span>
          <button type="button" disabled={busy} onClick={() => send(false)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 disabled:opacity-60">
            Desfazer
          </button>
        </p>
      ) : (
        <button type="button" disabled={busy} onClick={() => send(true)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-ink px-4 py-1.5 text-[14px] font-semibold leading-tight text-ink transition-colors hover:bg-sunken disabled:opacity-60">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <PackageCheck className="size-4" aria-hidden />} Avisar que está pronto
        </button>
      )}
    </div>
  );
}
