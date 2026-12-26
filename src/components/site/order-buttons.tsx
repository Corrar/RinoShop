"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { clearOrders, deleteOrder } from "@/app/(site)/pedidos/actions";
import { forgetOrders } from "@/components/site/local-orders";

/** "Remover" de um pedido do histórico (com confirmação) */
export function DeleteOrderButton({ orderId, className }: { orderId: string; className?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label="Remover do histórico"
      title="Remover do histórico"
      onClick={() => {
        if (!confirm("Remover este pedido do seu histórico?")) return;
        start(async () => {
          if ((await runAction(() => deleteOrder(orderId)))?.ok) forgetOrders([orderId]);
        });
      }}
      className={cn(
        "hit press grid size-9 place-items-center rounded-full text-fg-3 transition-colors hover:bg-sunken hover:text-fg-2 disabled:opacity-50",
        className,
      )}
    >
      <Trash2 className="size-4 sm:size-[18px]" strokeWidth={2} />
    </button>
  );
}

/** Apagar todo o histórico (`ids`: os pedidos que saem) */
export function ClearOrdersButton({ ids }: { ids: string[] }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm("Apagar todo o seu histórico de pedidos? Isso não cancela nada na loja.")) return;
        start(async () => {
          if ((await runAction(() => clearOrders()))?.ok) forgetOrders(ids);
        });
      }}
      className="hit relative text-[12.5px] sm:text-[13.5px] font-medium text-fg-2 underline-offset-2 hover:text-coral hover:underline disabled:opacity-50"
    >
      {pending ? "Apagando…" : "Apagar histórico"}
    </button>
  );
}
