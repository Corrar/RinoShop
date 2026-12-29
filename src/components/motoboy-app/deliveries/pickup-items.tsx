"use client";

import { Check } from "lucide-react";
import { useLocalStore } from "@/components/site/cart/local-store";
import type { Delivery } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { checkedOf, checkStore, toggleCheck } from "./checks";

/** Na loja: marcar cada item ao receber o pacote. Ajuda a não sair faltando nada; não trava a saída */
export function PickupItems({ orderId, items }: { orderId: string; items: Delivery["items"] }) {
  const on = checkedOf(useLocalStore(checkStore), orderId, items.length);
  const all = on.length === items.length;
  return (
    <div className="pb-2">
      <ul className="grid gap-1.5">
        {items.map((it, i) => (
          <li key={i}>
            <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2 text-[14.5px] leading-snug text-ink transition-colors has-focus-visible:ring-4 has-focus-visible:ring-ink/10", on.includes(i) ? "bg-mint-soft" : "bg-sunken")}>
              <input type="checkbox" checked={on.includes(i)} onChange={() => checkStore.set((s) => toggleCheck(s, orderId, items.length, i))} className="sr-only" />
              <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", on.includes(i) ? "border-mint bg-mint text-white" : "border-line-2 bg-card")}>
                {on.includes(i) && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <b className="font-semibold tabular-nums">{it.qty}×</b> {it.name}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <p role="status" className={cn("mt-2 px-1 text-[13px] font-medium", all ? "text-mint-deep" : "text-fg-2")}>
          {all ? "Tudo conferido." : `${on.length} de ${items.length} conferidos.`}
        </p>
      )}
    </div>
  );
}
