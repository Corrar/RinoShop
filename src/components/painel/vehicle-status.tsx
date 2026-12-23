"use client";

import { useOptimistic, useTransition } from "react";
import { setVehicleStatus } from "@/app/painel/veiculos/actions";
import { toast } from "@/components/ui/toast";
import { runAction } from "@/lib/safe-action";
import { SOLD_VISIBLE_DAYS, STATUS_LABEL, VEHICLE_STATUS, type VehicleStatus as Status } from "@/lib/vehicles";
import { cn } from "@/lib/utils";

const DONE: Record<Status, string> = {
  AVAILABLE: "De volta à venda.",
  RESERVED: "Marcado como reservado.",
  SOLD: `Vendido! Ele fica ${SOLD_VISIBLE_DAYS} dias na sua página com o aviso “Vendido”, sem preço.`,
};

/** Disponível | Reservado | Vendido num toque, direto na lista */
export function VehicleStatus({ id, status, title }: { id: string; status: Status; title: string }) {
  const [pending, start] = useTransition();
  const [now, setNow] = useOptimistic(status);
  return (
    <div role="radiogroup" aria-label={`Situação de ${title}`} className="flex w-full rounded-full bg-sunken p-1 sm:w-fit">
      {VEHICLE_STATUS.map((s) => {
        const on = s === now;
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={pending}
            onClick={() => {
              if (on) return;
              start(async () => {
                setNow(s);
                // runAction devolve null na falha (e já avisa)
                if (await runAction(async () => (await setVehicleStatus(id, s), true))) toast.success(DONE[s]);
              });
            }}
            className={cn(
              "h-9 flex-1 rounded-full px-3 text-[13.5px] font-semibold transition-colors sm:flex-none sm:px-4",
              !on ? "text-fg-2 hover:text-ink" : s === "AVAILABLE" ? "bg-card text-mint shadow-sm" : s === "RESERVED" ? "bg-amber text-[#3D2A00]" : "bg-ink text-on-ink",
            )}
          >
            {STATUS_LABEL[s]}
          </button>
        );
      })}
    </div>
  );
}
