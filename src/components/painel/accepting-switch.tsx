"use client";

import { useState, useTransition } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { setAcceptingOrders } from "@/app/painel/pedidos/actions";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { PauseDialog } from "./pause-dialog";

/**
 * "Recebendo pedidos" no início do painel: pausar e retomar sem abrir Pedidos.
 * O estado vem sempre do servidor (a ação atualiza a página), então a pausa com hora
 * marcada e a mudança feita em outro aparelho aparecem iguais aqui e no quadro.
 */
export function AcceptingSwitch({ accepting, resume }: { accepting: boolean; resume: string | null }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, start] = useTransition();
  const apply = (next: boolean, minutes: number | null) => {
    setChoosing(false);
    start(async () => {
      await runAction(() => setAcceptingOrders(next, minutes));
    });
  };
  const Icon = busy ? Loader2 : accepting ? Pause : Play;
  return (
    <>
      <div className={cn("flex min-h-[60px] items-center gap-3 px-4 py-2.5 sm:px-5", !accepting && "bg-amber/10")}>
        <span className={cn("size-2.5 shrink-0 rounded-full", accepting ? "bg-mint" : "bg-amber")} aria-hidden />
        <span className="grid min-w-0 flex-1 leading-tight">
          <b className="text-[14.5px] font-semibold text-ink">{accepting ? "Recebendo pedidos" : "Pedidos pausados"}</b>
          {!accepting && <span className="mt-0.5 text-[12.5px] text-fg-2">{resume ? `A loja ${resume} sozinha.` : "Até você retomar."}</span>}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => (accepting ? setChoosing(true) : apply(true, null))}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-50",
            accepting ? "border-[1.5px] border-line-2 text-ink hover:border-ink" : "bg-ink text-on-ink",
          )}
        >
          <Icon className={cn("size-3.5", busy && "animate-spin")} aria-hidden />
          {accepting ? "Pausar" : "Retomar"}
        </button>
      </div>
      {choosing && <PauseDialog onClose={() => setChoosing(false)} onPick={(m) => apply(false, m)} />}
    </>
  );
}
